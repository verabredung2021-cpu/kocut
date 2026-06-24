"""
FILE: services/api/app/routes/highlights.py
POST /highlights/extract — extract short-form highlight candidates from a transcript.
"""
from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..llm.summarize import extract_highlights
from ..ml.highlight_score import rescore_highlights

logger = logging.getLogger("cutback.highlights")
router = APIRouter()


class SegmentIn(BaseModel):
    start: float
    end: float
    text: str


class HighlightExtractRequest(BaseModel):
    segments: list[SegmentIn]
    wav_path: str | None = None    # for audio-based rescoring
    max_results: int = 10
    min_duration_s: float = 25.0
    max_duration_s: float = 65.0


class Highlight(BaseModel):
    start: float
    end: float
    duration: float
    title: str
    score: float
    reason: str


class HighlightExtractResponse(BaseModel):
    highlights: list[Highlight]
    bullet_points: list[str]
    total_duration: float


@router.post("/extract", response_model=HighlightExtractResponse)
async def extract(req: HighlightExtractRequest) -> HighlightExtractResponse:
    if not req.segments:
        raise HTTPException(status_code=400, detail="No segments provided")

    full_text = " ".join(s.text for s in req.segments)
    total_duration = req.segments[-1].end if req.segments else 0

    logger.info("Extracting highlights from %.0fs of content (%d segs)",
                total_duration, len(req.segments))

    # LLM extraction
    llm_result = await extract_highlights(
        segments=[s.model_dump() for s in req.segments],
        min_dur=req.min_duration_s,
        max_dur=req.max_duration_s,
        max_results=req.max_results,
    )

    highlights_raw = llm_result.get("highlights", [])
    bullet_points  = llm_result.get("bullet_points", [])

    # Audio-feature rescoring
    if req.wav_path:
        try:
            highlights_raw = rescore_highlights(highlights_raw, req.wav_path)
        except Exception as e:
            logger.warning("Audio rescoring failed: %s", e)

    # Sort by final score
    highlights_raw.sort(key=lambda h: h.get("score", 0), reverse=True)
    highlights_raw = highlights_raw[:req.max_results]

    highlights = [
        Highlight(
            start=h["start"],
            end=h["end"],
            duration=round(h["end"] - h["start"], 1),
            title=h.get("title", ""),
            score=round(h.get("score", 0.5), 3),
            reason=h.get("reason", ""),
        )
        for h in highlights_raw
    ]

    return HighlightExtractResponse(
        highlights=highlights,
        bullet_points=bullet_points,
        total_duration=round(total_duration, 1),
    )
