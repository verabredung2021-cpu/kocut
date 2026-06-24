"""
KoCut direct Premiere sequence transcription.

This route does not require a WAV rendered by Premiere/AME. The CEP panel sends a
manifest of audio clips from the active Premiere sequence. The backend decodes the
original source media files directly into an in-memory 16 kHz mono timeline buffer
and sends that ndarray to faster-whisper.
"""
from __future__ import annotations

import logging
import os
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, Field

from ..config import settings
from ..ws_hub import stream_segments
from .transcribe import transcribe_with_fallback, Segment, WordTimestamp, TranscribeResponse

logger = logging.getLogger("kocut.transcribe_sequence")
router = APIRouter()


class SequenceAudioClip(BaseModel):
    media_path: str
    clip_name: str | None = None
    track_index: int | None = None
    clip_index: int | None = None
    timeline_start: float
    timeline_end: float
    source_start: float = 0.0
    source_end: float | None = None
    speed_percent: float = 100.0
    muted: bool = False


class SequenceAudioManifest(BaseModel):
    version: int = 1
    mode: str = "direct_media_decode"
    sequenceID: str | None = None
    sequenceName: str | None = None
    duration: float | None = None
    sample_rate: int = 16000
    clips: list[SequenceAudioClip]
    debug: dict[str, Any] | None = None


class TranscribeSequenceRequest(BaseModel):
    sequence: SequenceAudioManifest
    language: str = "ko"
    model: str = Field(default="large-v3", pattern="^(large-v3|turbo|large-v2|medium|small|base)$")
    vad_filter: bool = True
    word_timestamps: bool = True


def _decode_media_cached(path: str, sample_rate: int, cache: dict[str, Any]):
    """Decode a source media file to mono float32 PCM at sample_rate."""
    if path in cache:
        return cache[path]
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    try:
        from faster_whisper.audio import decode_audio
    except Exception as exc:
        raise RuntimeError(
            "faster-whisper audio decoder is unavailable. Install faster-whisper/PyAV first."
        ) from exc
    audio = decode_audio(path, sampling_rate=sample_rate)
    cache[path] = audio
    return audio


def _premiere_seconds(value: Any) -> float:
    """Normalize Premiere seconds/ticks values sent by ExtendScript."""
    if value is None:
        return 0.0
    try:
        n = float(value)
    except Exception:
        return 0.0
    if abs(n) > 1_000_000:
        return n / 254_016_000_000.0
    return n


def _build_timeline_audio(manifest: SequenceAudioManifest):
    try:
        import numpy as np
    except Exception as exc:
        raise RuntimeError("numpy is required for direct sequence transcription") from exc

    sr = int(manifest.sample_rate or 16000)
    if sr <= 0:
        sr = 16000

    usable = [c for c in manifest.clips if not c.muted]
    if not usable:
        raise ValueError("The Premiere sequence manifest contains no usable audio clips.")

    duration = _premiere_seconds(manifest.duration or 0.0)
    if duration <= 0:
        duration = max(_premiere_seconds(c.timeline_end) for c in usable)
    if duration <= 0:
        raise ValueError("Could not determine sequence duration from the Premiere manifest.")

    # Guard against accidentally allocating huge buffers.
    if duration > 8 * 60 * 60:
        raise ValueError(f"Sequence is too long for direct in-memory transcription: {duration:.1f}s")

    n_samples = max(1, int(round(duration * sr)) + sr)
    mix = np.zeros(n_samples, dtype=np.float32)
    weight = np.zeros(n_samples, dtype=np.float32)
    cache: dict[str, Any] = {}
    warnings: list[str] = []

    for clip in sorted(usable, key=lambda c: (c.timeline_start, c.track_index or 0, c.clip_index or 0)):
        path = clip.media_path
        if not path:
            warnings.append(f"Skipped clip without media path: {clip.clip_name or ''}")
            continue
        try:
            source_audio = _decode_media_cached(path, sr, cache)
        except FileNotFoundError:
            warnings.append(f"Source media not found: {path}")
            continue
        except Exception as exc:
            warnings.append(f"Could not decode source media {path}: {exc}")
            continue

        timeline_start = max(0.0, _premiere_seconds(clip.timeline_start))
        timeline_end = max(timeline_start, _premiere_seconds(clip.timeline_end))
        src_start = max(0.0, _premiere_seconds(clip.source_start))
        src_end = _premiere_seconds(clip.source_end) if clip.source_end is not None else None
        needed = int(round((timeline_end - timeline_start) * sr))
        if needed <= 0:
            continue

        src0 = max(0, int(round(src_start * sr)))
        if src_end is not None and src_end > src_start:
            src_limit = max(src0, int(round(src_end * sr)))
            chunk = source_audio[src0:src_limit]
            if len(chunk) > needed:
                chunk = chunk[:needed]
        else:
            chunk = source_audio[src0:src0 + needed]

        if len(chunk) == 0:
            warnings.append(f"Decoded zero samples for clip: {clip.clip_name or path}")
            continue

        # Speed/remap cannot be perfectly reconstructed from CEP without deeper APIs.
        # Leave the timeline duration authoritative and trim/pad the source chunk.
        if len(chunk) > needed:
            chunk = chunk[:needed]
        elif len(chunk) < needed:
            pad = np.zeros(needed - len(chunk), dtype=np.float32)
            chunk = np.concatenate([chunk.astype(np.float32, copy=False), pad])

        dst0 = max(0, int(round(timeline_start * sr)))
        dst1 = min(n_samples, dst0 + len(chunk))
        if dst1 <= dst0:
            continue
        chunk = chunk[:dst1 - dst0].astype(np.float32, copy=False)
        mix[dst0:dst1] += chunk
        weight[dst0:dst1] += 1.0

    if float(weight.max(initial=0.0)) <= 0:
        detail = "Direct decode found clips, but none produced audio samples. " + "; ".join(warnings[:8])
        raise ValueError(detail)

    overlap = weight > 1.0
    mix[overlap] = mix[overlap] / weight[overlap]
    mix = np.clip(mix, -1.0, 1.0)

    last = int(max(1, min(n_samples, max((_premiere_seconds(c.timeline_end) for c in usable), default=duration) * sr + sr)))
    mix = mix[:last]
    return mix, sr, warnings


@router.post("/sequence", response_model=TranscribeResponse)
async def transcribe_sequence(req: TranscribeSequenceRequest, bg: BackgroundTasks) -> TranscribeResponse:
    if not req.sequence.clips:
        raise HTTPException(status_code=400, detail="No audio clips were returned by Premiere JSX.")

    try:
        audio, sr, warnings = _build_timeline_audio(req.sequence)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Direct Premiere sequence audio decode failed: {exc}") from exc

    job_id = str(uuid.uuid4())
    device = "cuda" if settings.use_gpu else "cpu"

    logger.info(
        "Direct sequence transcription: sequence=%s clips=%d samples=%d sr=%d model=%s warnings=%d",
        req.sequence.sequenceName or req.sequence.sequenceID,
        len(req.sequence.clips),
        len(audio),
        sr,
        req.model,
        len(warnings),
    )
    for w in warnings[:10]:
        logger.warning("Direct sequence warning: %s", w)

    segments_raw, info = transcribe_with_fallback(
        req.model,
        device,
        audio,
        language=req.language,
        vad_filter=req.vad_filter,
        word_timestamps=req.word_timestamps,
        beam_size=5,
    )

    segments: list[Segment] = []
    for seg in segments_raw:
        words = []
        if req.word_timestamps and getattr(seg, "words", None):
            words = [
                WordTimestamp(
                    start=float(w.start or 0.0),
                    end=float(w.end or 0.0),
                    word=str(w.word or ""),
                    prob=float(getattr(w, "probability", 0.0) or 0.0),
                )
                for w in seg.words
            ]
        segments.append(Segment(start=float(seg.start), end=float(seg.end), text=seg.text.strip(), words=words))

    bg.add_task(stream_segments, job_id, [s.model_dump() for s in segments])

    return TranscribeResponse(
        job_id=job_id,
        segments=segments,
        language=getattr(info, "language", req.language),
        duration=float(len(audio) / sr),
    )