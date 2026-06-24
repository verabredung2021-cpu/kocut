"""
FILE: services/api/app/routes/multicam.py
POST /multicam/plan — builds a cut list from diarization + user track mapping.
POST /multicam/diarize — runs pyannote speaker diarization.
"""
from __future__ import annotations

import logging
import os

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..ml.diarize import run_diarization

logger = logging.getLogger("cutback.multicam")
router = APIRouter()


class DiarizeRequest(BaseModel):
    wav_path: str
    num_speakers: int | None = None   # None = auto-detect


class SpeakerSegment(BaseModel):
    start: float
    end: float
    speaker_id: str


class DiarizeResponse(BaseModel):
    segments: list[SpeakerSegment]
    speakers: list[str]
    duration: float


class MulticamPlanRequest(BaseModel):
    diarization: list[SpeakerSegment]
    mapping: dict[str, str]  # e.g. { "V1": "SPEAKER_00", "V2": "SPEAKER_01", "V3": "wide" }
    min_shot_ms: int = Field(default=1200, ge=200)
    wide_fallback: str = "V3"


class CutEntry(BaseModel):
    start: float
    end: float
    target_track: int   # 1-indexed
    speaker_id: str


class MulticamPlanResponse(BaseModel):
    cuts: list[CutEntry]
    total_cuts: int
    duration: float


@router.post("/diarize", response_model=DiarizeResponse)
async def diarize(req: DiarizeRequest) -> DiarizeResponse:
    if not os.path.exists(req.wav_path):
        raise HTTPException(status_code=400, detail=f"File not found: {req.wav_path}")

    logger.info("Diarizing %s  num_speakers=%s", req.wav_path, req.num_speakers)
    raw = run_diarization(req.wav_path, num_speakers=req.num_speakers)

    segments = [SpeakerSegment(**s) for s in raw["segments"]]
    return DiarizeResponse(
        segments=segments,
        speakers=raw["speakers"],
        duration=raw["duration"],
    )


@router.post("/plan", response_model=MulticamPlanResponse)
def plan_multicam(req: MulticamPlanRequest) -> MulticamPlanResponse:
    """
    Convert diarization + track mapping into a per-segment cut list.
    Short cuts (<min_shot_ms) are absorbed into the wide_fallback track.
    """
    min_shot_s = req.min_shot_ms / 1000.0

    # Invert mapping: speaker_id → track label (e.g. "SPEAKER_00" → "V1")
    speaker_to_track: dict[str, str] = {}
    for track_label, speaker_id in req.mapping.items():
        if speaker_id != "wide":
            speaker_to_track[speaker_id] = track_label

    # Parse wide fallback track index
    wide_track = _track_label_to_index(req.wide_fallback)

    cuts: list[CutEntry] = []
    for seg in sorted(req.diarization, key=lambda s: s.start):
        duration = seg.end - seg.start
        track_label = speaker_to_track.get(seg.speaker_id, req.wide_fallback)

        if duration < min_shot_s:
            # Too short → use wide
            track_idx = wide_track
        else:
            track_idx = _track_label_to_index(track_label)

        cuts.append(CutEntry(
            start=round(seg.start, 4),
            end=round(seg.end, 4),
            target_track=track_idx,
            speaker_id=seg.speaker_id,
        ))

    # Merge consecutive cuts on same track
    cuts = _merge_consecutive(cuts)

    total_duration = cuts[-1].end if cuts else 0.0

    return MulticamPlanResponse(
        cuts=cuts,
        total_cuts=len(cuts),
        duration=round(total_duration, 2),
    )


def _track_label_to_index(label: str) -> int:
    """Convert 'V1' → 1, 'V2' → 2, etc."""
    if label.startswith("V"):
        try:
            return int(label[1:])
        except ValueError:
            pass
    return 1


def _merge_consecutive(cuts: list[CutEntry]) -> list[CutEntry]:
    """Merge adjacent cuts targeting the same track."""
    if not cuts:
        return cuts
    merged = [cuts[0]]
    for cut in cuts[1:]:
        prev = merged[-1]
        if cut.target_track == prev.target_track and cut.start <= prev.end + 0.05:
            # Extend previous cut
            merged[-1] = CutEntry(
                start=prev.start,
                end=cut.end,
                target_track=prev.target_track,
                speaker_id=prev.speaker_id,
            )
        else:
            merged.append(cut)
    return merged
