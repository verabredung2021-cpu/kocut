"""
FILE: tests/backend/ml/test_llm.py
Tests for LLM modules (split_subs, translate, summarize) — all Anthropic calls mocked.
"""
from __future__ import annotations

import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest


# ── split_subs ────────────────────────────────────────────────────────────────

class TestSplitSubs:
    SEGMENTS = [
        {
            "start": 0.0, "end": 5.0, "text": "안녕하세요 반갑습니다",
            "words": [
                {"start": 0.0, "end": 1.0, "word": "안녕하세요", "prob": 0.95},
                {"start": 1.5, "end": 2.5, "word": "반갑습니다", "prob": 0.93},
            ]
        }
    ]

    EXPECTED_SUBS = [{"start": 0.0, "end": 2.5, "text": "안녕하세요 반갑습니다"}]

    def _make_mock_response(self, json_data):
        mock_content = MagicMock()
        mock_content.text = json.dumps(json_data)
        mock_response = MagicMock()
        mock_response.content = [mock_content]
        return mock_response

    @patch("services.api.app.llm.split_subs.anthropic.Anthropic")
    def test_basic_split(self, mock_anthropic_cls):
        mock_client = MagicMock()
        mock_client.messages.create.return_value = self._make_mock_response(self.EXPECTED_SUBS)
        mock_anthropic_cls.return_value = mock_client

        from services.api.app.llm.split_subs import split_into_subtitle_lines
        result = split_into_subtitle_lines(self.SEGMENTS)

        assert len(result) == 1
        assert result[0]["text"] == "안녕하세요 반갑습니다"
        assert result[0]["start"] == 0.0

    @patch("services.api.app.llm.split_subs.anthropic.Anthropic")
    def test_json_parse_error_falls_back_to_segments(self, mock_anthropic_cls):
        mock_client = MagicMock()
        mock_content = MagicMock()
        mock_content.text = "INVALID JSON {{{{"
        mock_response = MagicMock()
        mock_response.content = [mock_content]
        mock_client.messages.create.return_value = mock_response
        mock_anthropic_cls.return_value = mock_client

        from services.api.app.llm.split_subs import split_into_subtitle_lines
        result = split_into_subtitle_lines(self.SEGMENTS)

        # Graceful fallback — returns original segments
        assert len(result) == 1
        assert result[0]["text"] == self.SEGMENTS[0]["text"]

    @patch("services.api.app.llm.split_subs.anthropic.Anthropic")
    def test_strips_markdown_fences(self, mock_anthropic_cls):
        mock_client = MagicMock()
        mock_content = MagicMock()
        mock_content.text = "```json\n" + json.dumps(self.EXPECTED_SUBS) + "\n```"
        mock_response = MagicMock()
        mock_response.content = [mock_content]
        mock_client.messages.create.return_value = mock_response
        mock_anthropic_cls.return_value = mock_client

        from services.api.app.llm.split_subs import split_into_subtitle_lines
        result = split_into_subtitle_lines(self.SEGMENTS)
        assert len(result) == 1

    @patch("services.api.app.llm.split_subs.anthropic.Anthropic")
    def test_empty_segments_returns_empty(self, mock_anthropic_cls):
        from services.api.app.llm.split_subs import split_into_subtitle_lines
        result = split_into_subtitle_lines([])
        mock_anthropic_cls.assert_not_called()
        assert result == []

    @patch("services.api.app.llm.split_subs.anthropic.Anthropic")
    def test_chunking_long_content(self, mock_anthropic_cls):
        """Content > 600s should be split into multiple API calls."""
        # 3 chunks of 250s each (750s total)
        segments = [
            {"start": i * 1.0, "end": i * 1.0 + 1.0, "text": f"세그먼트 {i}",
             "words": [{"start": i * 1.0, "end": i * 1.0 + 1.0, "word": f"세그먼트{i}", "prob": 0.9}]}
            for i in range(750)
        ]

        mock_client = MagicMock()
        call_count = 0

        def mock_create(**kwargs):
            nonlocal call_count
            call_count += 1
            mock_content = MagicMock()
            mock_content.text = json.dumps([{"start": 0.0, "end": 1.0, "text": "test"}])
            mock_response = MagicMock()
            mock_response.content = [mock_content]
            return mock_response

        mock_client.messages.create.side_effect = mock_create
        mock_anthropic_cls.return_value = mock_client

        from importlib import reload
        import services.api.app.llm.split_subs as m
        reload(m)

        result = m.split_into_subtitle_lines(segments)
        # Should have made 2 API calls (750s / 600s = 2 chunks)
        assert call_count >= 2


# ── translate ─────────────────────────────────────────────────────────────────

class TestTranslate:
    SUBS_KO = [
        {"start": 0.0, "end": 2.0, "text": "안녕하세요"},
        {"start": 2.0, "end": 4.0, "text": "감사합니다"},
    ]
    SUBS_EN = [
        {"start": 0.0, "end": 2.0, "text": "Hello"},
        {"start": 2.0, "end": 4.0, "text": "Thank you"},
    ]

    @pytest.mark.asyncio
    @patch("services.api.app.llm.translate.anthropic.AsyncAnthropic")
    async def test_basic_translation(self, mock_cls):
        mock_client = AsyncMock()
        mock_content = MagicMock()
        mock_content.text = json.dumps(self.SUBS_EN)
        mock_response = MagicMock()
        mock_response.content = [mock_content]
        mock_client.messages.create = AsyncMock(return_value=mock_response)
        mock_cls.return_value = mock_client

        from services.api.app.llm.translate import translate_subtitles
        result = await translate_subtitles(self.SUBS_KO, "en")

        assert len(result) == 2
        assert result[0]["text"] == "Hello"
        assert result[1]["text"] == "Thank you"
        # Timings preserved
        assert result[0]["start"] == 0.0
        assert result[1]["end"] == 4.0

    @pytest.mark.asyncio
    @patch("services.api.app.llm.translate.anthropic.AsyncAnthropic")
    async def test_length_mismatch_padded(self, mock_cls):
        """If LLM returns fewer items than input, should be padded with originals."""
        mock_client = AsyncMock()
        mock_content = MagicMock()
        # Return only 1 item for 2-item input
        mock_content.text = json.dumps([{"start": 0.0, "end": 2.0, "text": "Hello"}])
        mock_response = MagicMock()
        mock_response.content = [mock_content]
        mock_client.messages.create = AsyncMock(return_value=mock_response)
        mock_cls.return_value = mock_client

        from services.api.app.llm.translate import translate_subtitles
        result = await translate_subtitles(self.SUBS_KO, "en")

        # Should be padded to length 2
        assert len(result) == 2

    @pytest.mark.asyncio
    @patch("services.api.app.llm.translate.anthropic.AsyncAnthropic")
    async def test_empty_input(self, mock_cls):
        from services.api.app.llm.translate import translate_subtitles
        result = await translate_subtitles([], "en")
        mock_cls.assert_not_called()
        assert result == []


# ── summarize ─────────────────────────────────────────────────────────────────

class TestSummarize:
    SEGMENTS = [
        {"start": 0.0, "end": 60.0, "text": "오늘 주제는 건강입니다. 여러분의 건강을 위한 팁을 알려드리겠습니다."},
        {"start": 60.0, "end": 120.0, "text": "첫 번째는 규칙적인 운동입니다. 하루 30분 운동이 중요합니다."},
        {"start": 120.0, "end": 180.0, "text": "두 번째는 충분한 수면입니다. 7-8시간 수면을 권장합니다."},
    ]

    MOCK_RESULT = {
        "bullet_points": ["규칙적인 운동 (하루 30분)", "충분한 수면 (7-8시간)"],
        "highlights": [
            {"start": 60.0, "end": 120.0, "title": "운동의 중요성", "score": 0.88, "reason": "명확한 팁"},
        ]
    }

    @pytest.mark.asyncio
    @patch("services.api.app.llm.summarize.anthropic.AsyncAnthropic")
    async def test_extract_highlights(self, mock_cls):
        mock_client = AsyncMock()
        mock_content = MagicMock()
        mock_content.text = json.dumps(self.MOCK_RESULT)
        mock_response = MagicMock()
        mock_response.content = [mock_content]
        mock_client.messages.create = AsyncMock(return_value=mock_response)
        mock_cls.return_value = mock_client

        from services.api.app.llm.summarize import extract_highlights
        result = await extract_highlights(self.SEGMENTS, min_dur=30.0, max_dur=90.0)

        assert len(result["highlights"]) == 1
        assert result["highlights"][0]["title"] == "운동의 중요성"
        assert len(result["bullet_points"]) == 2

    @pytest.mark.asyncio
    @patch("services.api.app.llm.summarize.anthropic.AsyncAnthropic")
    async def test_duration_filter_removes_out_of_range(self, mock_cls):
        """Highlights outside min/max duration should be filtered out."""
        mock_client = AsyncMock()
        mock_content = MagicMock()
        mock_content.text = json.dumps({
            "bullet_points": [],
            "highlights": [
                {"start": 0.0, "end": 10.0, "title": "Too short", "score": 0.9, "reason": ""},
                {"start": 60.0, "end": 120.0, "title": "Good length", "score": 0.9, "reason": ""},
                {"start": 200.0, "end": 400.0, "title": "Too long", "score": 0.9, "reason": ""},
            ]
        })
        mock_response = MagicMock()
        mock_response.content = [mock_content]
        mock_client.messages.create = AsyncMock(return_value=mock_response)
        mock_cls.return_value = mock_client

        from services.api.app.llm.summarize import extract_highlights
        result = await extract_highlights(self.SEGMENTS, min_dur=30.0, max_dur=90.0)

        # Only "Good length" (60s) should survive
        assert len(result["highlights"]) == 1
        assert result["highlights"][0]["title"] == "Good length"
