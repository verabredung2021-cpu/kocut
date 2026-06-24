"""
FILE: services/api/app/llm/translate.py
Translates subtitle arrays using Claude with prompt caching.
Sends the entire array in one request; returns same-length translated array.
"""
from __future__ import annotations

import json
import logging
from typing import Literal

import anthropic

from ..config import settings

logger = logging.getLogger("cutback.llm.translate")

LANG_NAMES = {"en": "English", "ja": "Japanese", "zh": "Chinese", "es": "Spanish"}

SYSTEM_PROMPT_TEMPLATE = """You are a professional subtitle translator specializing in video content.

Rules:
1. Translate the Korean subtitle array into {target_lang}.
2. Return ONLY a JSON array with the same number of elements — no preamble.
3. Each element: {{ "start": <float>, "end": <float>, "text": "<translated>" }}
4. Keep text length roughly proportional to the original (max {max_chars} characters per line).
5. Prioritize natural meaning over literal translation.
6. Preserve timing values (start/end) exactly as provided."""


async def translate_subtitles(
    subtitles: list[dict],
    target_lang: Literal["en", "ja", "zh", "es"] = "en",
    max_chars_per_line: int = 42,
) -> list[dict]:
    """
    Translate a subtitle array to the target language.
    Returns same-length array with translated text.
    """
    if not subtitles:
        return []

    client = anthropic.AsyncAnthropic(api_key=settings.get_anthropic_key())
    lang_name = LANG_NAMES.get(target_lang, target_lang)
    system_prompt = SYSTEM_PROMPT_TEMPLATE.format(
        target_lang=lang_name,
        max_chars=max_chars_per_line,
    )

    # Send in batches of 200 subtitles to avoid token limits
    batch_size = 200
    result: list[dict] = []

    for i in range(0, len(subtitles), batch_size):
        batch = subtitles[i: i + batch_size]
        translated = await _translate_batch(client, batch, system_prompt)
        result.extend(translated)

    return result


async def _translate_batch(
    client: anthropic.AsyncAnthropic,
    batch: list[dict],
    system_prompt: str,
) -> list[dict]:
    input_json = json.dumps(batch, ensure_ascii=False)

    try:
        response = await client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=4096,
            system=[
                {
                    "type": "text",
                    "text": system_prompt,
                    "cache_control": {"type": "ephemeral"},
                }
            ],
            messages=[
                {"role": "user", "content": input_json}
            ],
        )

        raw = response.content[0].text.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        raw = raw.strip()

        translated = json.loads(raw)

        # Validate length matches
        if len(translated) != len(batch):
            logger.warning(
                "Translation length mismatch: input=%d, output=%d — patching",
                len(batch), len(translated),
            )
            # Pad or trim to match
            while len(translated) < len(batch):
                translated.append(batch[len(translated)])
            translated = translated[:len(batch)]

        return translated

    except (json.JSONDecodeError, IndexError, anthropic.APIError) as e:
        logger.error("translate_batch error: %s", e)
        return batch  # return originals as fallback
