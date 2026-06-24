"""
FILE: services/api/app/llm/summarize.py
Extracts highlights and bullet-point summary from a transcript using Claude.
Uses prompt caching on system prompt.
"""
from __future__ import annotations

import json
import logging
from typing import Any

import anthropic

from ..config import settings

logger = logging.getLogger("cutback.llm.summarize")

SYSTEM_PROMPT = """You are a short-form video editor analyzing a Korean transcript.

Your task:
1. Identify 5–10 highlight segments (30–65 seconds each) that would make great Shorts/Reels.
2. Prioritize: starts mid-sentence or in media res (no intro), strong emotion, clear one-line insight.
3. Extract key bullet points from the full content.

Return ONLY valid JSON — no markdown, no preamble:
{
  "bullet_points": ["...", "..."],
  "highlights": [
    {
      "start": <float seconds>,
      "end": <float seconds>,
      "title": "<short title in Korean>",
      "score": <0.0–1.0>,
      "reason": "<why this is a good short>"
    }
  ]
}

Scoring criteria:
- 0.9+: Strong emotion, clear insight, no setup needed, perfect length
- 0.7–0.9: Good content, minor preamble or slightly long
- <0.7: Interesting but needs editing or context"""


async def extract_highlights(
    segments: list[dict[str, Any]],
    min_dur: float = 25.0,
    max_dur: float = 65.0,
    max_results: int = 10,
) -> dict[str, Any]:
    """
    Extract highlight candidates from transcript segments.
    Returns { bullet_points, highlights }
    """
    client = anthropic.AsyncAnthropic(api_key=settings.get_anthropic_key())

    # Prepare compact transcript
    transcript_lines = []
    for seg in segments:
        transcript_lines.append(
            f"[{seg['start']:.1f}–{seg['end']:.1f}] {seg['text']}"
        )
    transcript = "\n".join(transcript_lines)

    user_content = (
        f"DURATION CONSTRAINTS: min={min_dur}s, max={max_dur}s\n"
        f"MAX_RESULTS: {max_results}\n\n"
        f"TRANSCRIPT:\n{transcript}"
    )

    # Chunk if very long transcript
    if len(transcript) > 60000:
        return await _extract_chunked(client, segments, min_dur, max_dur, max_results)

    try:
        response = await client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=4096,
            system=[
                {
                    "type": "text",
                    "text": SYSTEM_PROMPT,
                    "cache_control": {"type": "ephemeral"},
                }
            ],
            messages=[
                {"role": "user", "content": user_content}
            ],
        )

        raw = response.content[0].text.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        raw = raw.strip()

        data = json.loads(raw)

        # Validate duration constraints
        highlights = []
        for h in data.get("highlights", []):
            dur = h.get("end", 0) - h.get("start", 0)
            if min_dur <= dur <= max_dur:
                highlights.append(h)

        return {
            "bullet_points": data.get("bullet_points", []),
            "highlights": highlights[:max_results],
        }

    except (json.JSONDecodeError, IndexError, anthropic.APIError) as e:
        logger.error("summarize LLM error: %s", e)
        return {"bullet_points": [], "highlights": []}


async def _extract_chunked(
    client: anthropic.AsyncAnthropic,
    segments: list[dict],
    min_dur: float,
    max_dur: float,
    max_results: int,
) -> dict[str, Any]:
    """Process very long transcripts in chunks and merge results."""
    chunk_size = len(segments) // 3  # 3 chunks
    chunk_size = max(chunk_size, 50)

    all_highlights: list[dict] = []
    all_bullets: list[str] = []

    for i in range(0, len(segments), chunk_size):
        chunk = segments[i: i + chunk_size]
        result = await extract_highlights(chunk, min_dur, max_dur, max_results)
        all_highlights.extend(result.get("highlights", []))
        all_bullets.extend(result.get("bullet_points", []))

    all_highlights.sort(key=lambda h: h.get("score", 0), reverse=True)
    return {
        "bullet_points": all_bullets[:10],
        "highlights": all_highlights[:max_results],
    }
