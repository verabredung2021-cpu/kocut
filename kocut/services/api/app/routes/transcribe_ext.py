"""
FILE: services/api/app/routes/transcribe_ext.py
Additional transcription routes: split subtitles + translate.
Mounted on the same /transcribe prefix in main.py.
"""
from __future__ import annotations

import logging
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from ..llm.split_subs import split_into_subtitle_lines
from ..llm.translate import translate_subtitles as do_translate

logger = logging.getLogger("cutback.transcribe_ext")
router = APIRouter()


class SegmentIn(BaseModel):
    start: float
    end: float
    text: str
    words: list[dict] = []


class SubtitleOut(BaseModel):
    start: float
    end: float
    text: str


class SplitSubsRequest(BaseModel):
    segments: list[SegmentIn]


class TranslateRequest(BaseModel):
    subtitles: list[SubtitleOut]
    target_lang: Literal["en", "ja", "zh", "es"] = "en"


@router.post("/split-subs", response_model=list[SubtitleOut])
async def split_subs(req: SplitSubsRequest) -> list[SubtitleOut]:
    segs = [s.model_dump() for s in req.segments]
    result = split_into_subtitle_lines(segs)
    return [SubtitleOut(**r) for r in result]


@router.post("/translate", response_model=list[SubtitleOut])
async def translate(req: TranslateRequest) -> list[SubtitleOut]:
    subs = [s.model_dump() for s in req.subtitles]
    result = await do_translate(subs, req.target_lang)
    return [SubtitleOut(**r) for r in result]
