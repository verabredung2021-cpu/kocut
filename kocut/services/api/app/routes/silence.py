"""
FILE: services/api/app/routes/silence.py
POST /silence/detect — detects silence regions, preserves laugher/applause.
"""
from __future__ import annotations

import logging
import os

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..ml.vad import detect_voiced_regions
from ..ml.sound_events import classify_audio_events

logger = logging.getLogger("cutback.silence")
router = APIRouter()


class SilenceDetectRequest(BaseModel):
    wav_path: str
    padding_ms: int = Field(default=120, ge=0, le=500)
    min_silence_ms: int = Field(default=400, ge=100)
    preserve_events: bool = True
    vad_threshold: float = Field(default=0.5, ge=0.0, le=1.0)


class CutRange(BaseModel):
    start: float
    end: float
    duration: float


class SilenceDetectResponse(BaseModel):
    cuts: list[CutRange]
    total_silence_s: float
    preserved_events: list[dict]
    stats: dict


@router.post("/detect", response_model=SilenceDetectResponse)
async def detect_silence(req: SilenceDetectRequest) -> SilenceDetectResponse:
    if not os.path.exists(req.wav_path):
        raise HTTPException(status_code=400, detail=f"File not found: {req.wav_path}")

    logger.info("VAD detect: %s  threshold=%.2f  padding=%dms",
                req.wav_path, req.vad_threshold, req.padding_ms)

    # Step 1: VAD — get voiced regions
    voiced = detect_voiced_regions(req.wav_path, threshold=req.vad_threshold)

    # Step 2: Invert to get silence regions
    audio_duration = _get_audio_duration(req.wav_path)
    silence_regions = _invert_voiced(voiced, audio_duration)

    # Step 3: Filter short silences
    min_silence_s = req.min_silence_ms / 1000.0
    silence_regions = [r for r in silence_regions if (r[1] - r[0]) >= min_silence_s]

    # Step 4: Sound event classification to preserve laughs/applause
    preserved: list[dict] = []
    cuts_raw: list[tuple[float, float]] = []

    if req.preserve_events and silence_regions:
        events = classify_audio_events(req.wav_path)
        preserve_classes = {
            "Laughter", "Giggle", "Chuckle", "Applause",
            "Cheering", "Crowd", "Gasp", "Speech",
        }
        for start, end in silence_regions:
            should_preserve = False
            for ev in events:
                if ev["class"] in preserve_classes and ev["score"] >= 0.4:
                    # Overlaps with this silence region?
                    if ev["start"] < end and ev["end"] > start:
                        should_preserve = True
                        preserved.append({
                            "start": start, "end": end,
                            "class": ev["class"], "score": ev["score"],
                        })
                        break
            if not should_preserve:
                cuts_raw.append((start, end))
    else:
        cuts_raw = silence_regions

    # Step 5: Apply padding (shrink each cut by padding on both sides)
    padding_s = req.padding_ms / 1000.0
    cuts: list[CutRange] = []
    for start, end in cuts_raw:
        cut_start = start + padding_s
        cut_end   = end - padding_s
        if cut_end > cut_start:
            cuts.append(CutRange(
                start=round(cut_start, 4),
                end=round(cut_end, 4),
                duration=round(cut_end - cut_start, 4),
            ))

    total_silence = sum(c.duration for c in cuts)

    return SilenceDetectResponse(
        cuts=cuts,
        total_silence_s=round(total_silence, 2),
        preserved_events=preserved,
        stats={
            "audio_duration": round(audio_duration, 2),
            "silence_ratio": round(total_silence / max(audio_duration, 0.001), 3),
            "cuts_count": len(cuts),
            "preserved_count": len(preserved),
        },
    )


def _get_audio_duration(wav_path: str) -> float:
    import wave
    try:
        with wave.open(wav_path, "r") as f:
            return f.getnframes() / float(f.getframerate())
    except Exception:
        return 0.0


def _invert_voiced(
    voiced: list[tuple[float, float]], total_duration: float
) -> list[tuple[float, float]]:
    """Given voiced regions, return unvoiced (silence) regions."""
    if not voiced:
        return [(0.0, total_duration)] if total_duration > 0 else []

    silence: list[tuple[float, float]] = []
    prev_end = 0.0

    for start, end in sorted(voiced):
        if start > prev_end:
            silence.append((prev_end, start))
        prev_end = max(prev_end, end)

    if prev_end < total_duration:
        silence.append((prev_end, total_duration))

    return silence
