"""
FILE: services/api/app/llm/split_subs.py
Splits word-level transcription segments into subtitle lines using Claude.
Uses prompt caching for the system prompt to reduce API costs.
"""
from __future__ import annotations

import json
import logging
from typing import Any

import anthropic

from ..config import settings

logger = logging.getLogger("cutback.llm.split_subs")

SYSTEM_PROMPT = """너는 한국어 영상 자막 편집자다. 입력으로 들어온 단어 단위 타임스탬프를
읽고, 한 줄 자막이 자연스러운 호흡 단위(최대 8어절, 1.5~3.5초)로 끊어지게
재구성해라. 끊는 위치는 의미 단위(주어/서술어 경계, 조사 뒤, 쉼표 위치)를
우선한다. 출력은 JSON 배열만 — 다른 텍스트 금지.

출력 형식:
[
  { "start": 0.00, "end": 2.50, "text": "자막 텍스트" },
  ...
]"""

CHUNK_MAX_SECONDS = 600  # 10-minute chunks to stay within context


def split_into_subtitle_lines(
    segments: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Takes word-level segments and returns caption-ready subtitle lines.
    segments: [{ start, end, text, words: [{ start, end, word, prob }] }]
    Returns: [{ start, end, text }]
    """
    if not segments:
        return []

    client = anthropic.Anthropic(api_key=settings.get_anthropic_key())

    # Split into chunks of ≤ CHUNK_MAX_SECONDS
    chunks = _chunk_segments(segments, CHUNK_MAX_SECONDS)
    all_subtitles: list[dict] = []

    for chunk in chunks:
        subtitles = _process_chunk(client, chunk)
        all_subtitles.extend(subtitles)

    return all_subtitles


def _process_chunk(
    client: anthropic.Anthropic,
    segments: list[dict],
) -> list[dict]:
    # Build compact word-timestamp list for the LLM
    words_data = []
    for seg in segments:
        for w in seg.get("words", []):
            words_data.append({
                "s": round(w["start"], 2),
                "e": round(w["end"],   2),
                "w": w["word"].strip(),
            })

    if not words_data:
        # Fall back to using segment text directly
        return [{"start": s["start"], "end": s["end"], "text": s["text"]} for s in segments]

    user_content = json.dumps(words_data, ensure_ascii=False)

    try:
        response = client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=4096,
            system=[
                {
                    "type": "text",
                    "text": SYSTEM_PROMPT,
                    "cache_control": {"type": "ephemeral"},  # prompt caching
                }
            ],
            messages=[
                {"role": "user", "content": user_content}
            ],
        )

        raw = response.content[0].text.strip()
        # Strip markdown fences if present
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        raw = raw.strip()

        subtitles = json.loads(raw)
        return subtitles

    except (json.JSONDecodeError, IndexError, anthropic.APIError) as e:
        logger.error("split_subs LLM error: %s", e)
        # Graceful fallback: use original segments
        return [{"start": s["start"], "end": s["end"], "text": s["text"]} for s in segments]


def _chunk_segments(
    segments: list[dict], max_seconds: float
) -> list[list[dict]]:
    chunks: list[list[dict]] = []
    current: list[dict] = []
    chunk_start = 0.0

    for seg in segments:
        if current and (seg["start"] - chunk_start) > max_seconds:
            chunks.append(current)
            current = []
            chunk_start = seg["start"]
        current.append(seg)

    if current:
        chunks.append(current)

    return chunks or [[]]
