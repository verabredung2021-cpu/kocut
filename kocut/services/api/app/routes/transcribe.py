"""
FILE: services/api/app/routes/transcribe.py
POST /transcribe — transcribes a WAV file using faster-whisper.
Streams word-level segment results via WebSocket.
"""
from __future__ import annotations

import asyncio
import logging
import os
import uuid
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, Field

from ..config import settings
from ..ws_hub import broadcast, stream_segments

logger = logging.getLogger("kocut.transcribe")
router = APIRouter()

# Module-level model cache (lazy init)
_model_cache: dict[str, object] = {}


def _env_flag(name: str, default: bool | None = None) -> bool | None:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "y", "on"}


def _cuda_runtime_error(exc: BaseException) -> bool:
    msg = str(exc).lower()
    needles = (
        "cublas64_12.dll",
        "cublas64_11.dll",
        "cudnn",
        "cuda driver",
        "cuda runtime",
        "cannot be loaded",
        "library cublas",
    )
    return any(n in msg for n in needles)


def _effective_device(device: str = "auto") -> str:
    # Accept both the old Cutback env names and the renamed KoCut env names.
    if _env_flag("KOCUT_FORCE_CPU", False) or _env_flag("CUTBACK_FORCE_CPU", False):
        return "cpu"
    if _env_flag("KOCUT_USE_GPU", None) is False or _env_flag("CUTBACK_USE_GPU", None) is False:
        return "cpu"
    if device in ("cuda", "cpu"):
        return device
    try:
        if getattr(settings, "use_gpu", True):
            return "cuda"
    except Exception:
        pass
    return "cpu"


def clear_whisper_model_cache() -> None:
    _model_cache.clear()


def get_whisper_model(model_size: str, device: str = "auto"):
    """Lazy-load and cache the faster-whisper model."""
    from faster_whisper import WhisperModel

    selected = _effective_device(device)
    compute_type = os.environ.get("KOCUT_WHISPER_COMPUTE_TYPE") or os.environ.get("CUTBACK_WHISPER_COMPUTE_TYPE")
    if not compute_type:
        compute_type = "float16" if selected == "cuda" else "int8"

    key = f"{model_size}_{selected}_{compute_type}"
    if key not in _model_cache:
        try:
            _model_cache[key] = WhisperModel(
                model_size,
                device=selected,
                compute_type=compute_type,
                download_root=os.path.join(settings.model_dir, "whisper"),
            )
            logger.info("Loaded faster-whisper model: %s on %s compute_type=%s", model_size, selected, compute_type)
        except RuntimeError as exc:
            if selected == "cuda" and _cuda_runtime_error(exc):
                logger.warning("CUDA faster-whisper load failed (%s). Falling back to CPU int8.", exc)
                selected = "cpu"
                compute_type = "int8"
                key = f"{model_size}_{selected}_{compute_type}"
                _model_cache[key] = WhisperModel(
                    model_size,
                    device=selected,
                    compute_type=compute_type,
                    download_root=os.path.join(settings.model_dir, "whisper"),
                )
                logger.info("Loaded faster-whisper model: %s on CPU compute_type=int8", model_size)
            else:
                raise
    return _model_cache[key]


def transcribe_with_fallback(model_size: str, device: str, audio_or_path, **kwargs):
    """Run faster-whisper and fallback to CPU if CUDA DLLs are missing.

    This function returns a materialized segment list plus the info object because
    faster-whisper segment generation is lazy and CUDA errors often happen during
    iteration, not during model.transcribe() itself.
    """
    selected = _effective_device(device)
    model = get_whisper_model(model_size, selected)
    try:
        segments_raw, info = model.transcribe(audio_or_path, **kwargs)
        return list(segments_raw), info
    except RuntimeError as exc:
        if selected == "cuda" and _cuda_runtime_error(exc):
            logger.warning("CUDA faster-whisper runtime failed (%s). Retrying on CPU int8.", exc)
            # Avoid reusing any half-initialized CUDA model.
            for key in list(_model_cache.keys()):
                if "_cuda_" in key or key.endswith("_cuda_float16"):
                    _model_cache.pop(key, None)
            cpu_model = get_whisper_model(model_size, "cpu")
            segments_raw, info = cpu_model.transcribe(audio_or_path, **kwargs)
            return list(segments_raw), info
        raise

class TranscribeRequest(BaseModel):
    wav_path: str
    language: str = "ko"
    model: str = Field(default="large-v3", pattern="^(large-v3|turbo|large-v2|medium|small|base)$")
    vad_filter: bool = True
    word_timestamps: bool = True


class WordTimestamp(BaseModel):
    start: float
    end: float
    word: str
    prob: float


class Segment(BaseModel):
    start: float
    end: float
    text: str
    words: list[WordTimestamp] = []


class TranscribeResponse(BaseModel):
    job_id: str
    segments: list[Segment]
    language: str
    duration: float


@router.post("", response_model=TranscribeResponse)
async def transcribe(req: TranscribeRequest, bg: BackgroundTasks) -> TranscribeResponse:
    """
    Transcribe a WAV file.
    Returns synchronously with segments; also streams via WebSocket /ws/jobs/{job_id}.
    """
    if not os.path.exists(req.wav_path):
        raise HTTPException(status_code=400, detail=f"File not found: {req.wav_path}")

    job_id = str(uuid.uuid4())

    device = "cuda" if settings.use_gpu else "cpu"

    logger.info("Transcribing %s  model=%s  lang=%s", req.wav_path, req.model, req.language)

    segments_raw, info = transcribe_with_fallback(
        req.model,
        device,
        req.wav_path,
        language=req.language,
        vad_filter=req.vad_filter,
        word_timestamps=req.word_timestamps,
        beam_size=5,
    )

    segments: list[Segment] = []
    for seg in segments_raw:
        words = []
        if req.word_timestamps and seg.words:
            words = [
                WordTimestamp(start=w.start, end=w.end, word=w.word, prob=w.probability)
                for w in seg.words
            ]
        segments.append(Segment(
            start=seg.start,
            end=seg.end,
            text=seg.text.strip(),
            words=words,
        ))

    # Background: stream via WebSocket
    bg.add_task(
        stream_segments,
        job_id,
        [s.model_dump() for s in segments],
    )

    return TranscribeResponse(
        job_id=job_id,
        segments=segments,
        language=info.language,
        duration=info.duration,
    )


@router.get("/models")
def list_models() -> dict:
    """Return available whisper model options."""
    return {
        "models": [
            {"id": "large-v3", "label": "Large v3 (최고 정확도)", "vram_gb": 10},
            {"id": "turbo",    "label": "Turbo (빠름, Large-v2 수준)", "vram_gb": 6},
            {"id": "large-v2", "label": "Large v2", "vram_gb": 10},
            {"id": "medium",   "label": "Medium (중간)", "vram_gb": 5},
            {"id": "small",    "label": "Small (경량)", "vram_gb": 2},
        ],
        "current": settings.whisper_model,
    }
