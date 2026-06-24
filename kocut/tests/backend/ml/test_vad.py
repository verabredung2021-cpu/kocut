"""
FILE: tests/backend/ml/test_vad.py
Unit tests for VAD utilities and silence-inversion logic.
These test pure Python logic without loading the actual Silero model.
"""
from __future__ import annotations

import wave
from pathlib import Path

import numpy as np
import pytest

from services.api.app.routes.silence import _invert_voiced, _get_audio_duration


class TestInvertVoiced:
    def test_empty_voiced_returns_full_silence(self):
        result = _invert_voiced([], total_duration=10.0)
        assert result == [(0.0, 10.0)]

    def test_full_speech_returns_empty_silence(self):
        # voiced covers everything
        result = _invert_voiced([(0.0, 10.0)], total_duration=10.0)
        assert result == []

    def test_single_silence_at_start(self):
        # speech from 2s onwards
        result = _invert_voiced([(2.0, 10.0)], total_duration=10.0)
        assert len(result) == 1
        assert result[0] == (0.0, 2.0)

    def test_single_silence_at_end(self):
        result = _invert_voiced([(0.0, 8.0)], total_duration=10.0)
        assert result == [(8.0, 10.0)]

    def test_silence_in_middle(self):
        result = _invert_voiced([(0.0, 3.0), (7.0, 10.0)], total_duration=10.0)
        assert len(result) == 1
        assert abs(result[0][0] - 3.0) < 0.001
        assert abs(result[0][1] - 7.0) < 0.001

    def test_overlapping_voiced_regions(self):
        # regions overlap — should merge
        result = _invert_voiced([(0.0, 5.0), (4.0, 8.0)], total_duration=10.0)
        assert len(result) == 1
        assert result[0] == (8.0, 10.0)

    def test_multiple_silences(self):
        voiced = [(1.0, 3.0), (5.0, 7.0), (9.0, 10.0)]
        result = _invert_voiced(voiced, total_duration=10.0)
        assert len(result) == 3
        assert result[0] == (0.0, 1.0)
        assert result[1] == (3.0, 5.0)
        assert result[2] == (7.0, 9.0)

    def test_zero_duration(self):
        result = _invert_voiced([], total_duration=0.0)
        assert result == []

    def test_out_of_order_voiced_regions(self):
        # Should sort before processing
        result = _invert_voiced([(5.0, 7.0), (1.0, 3.0)], total_duration=10.0)
        assert len(result) == 3  # 0-1, 3-5, 7-10


class TestGetAudioDuration:
    def test_returns_correct_duration(self, tmp_path):
        path = str(tmp_path / "test.wav")
        sr = 16000
        seconds = 5
        with wave.open(path, "w") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sr)
            wf.writeframes(np.zeros(sr * seconds, dtype=np.int16).tobytes())

        duration = _get_audio_duration(path)
        assert abs(duration - seconds) < 0.01

    def test_nonexistent_file_returns_zero(self):
        duration = _get_audio_duration("/nonexistent/file.wav")
        assert duration == 0.0


class TestHighlightScoring:
    def test_normalize_rms_scores(self, tmp_path):
        from services.api.app.ml.highlight_score import rescore_highlights
        import wave

        # Create a WAV where second segment is louder
        path = str(tmp_path / "rms_test.wav")
        sr = 16000
        quiet = np.zeros(sr, dtype=np.int16)
        loud  = (np.sin(2 * np.pi * 440 * np.arange(sr) / sr) * 28000).astype(np.int16)

        with wave.open(path, "w") as wf:
            wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
            wf.writeframes(np.concatenate([quiet, loud]).tobytes())

        highlights = [
            {"start": 0.0, "end": 1.0, "score": 0.5},
            {"start": 1.0, "end": 2.0, "score": 0.5},
        ]
        result = rescore_highlights(highlights, path, llm_weight=0.0)

        # Louder segment should score higher with llm_weight=0
        assert result[1]["score"] > result[0]["score"]

    def test_missing_wav_returns_unchanged(self):
        from services.api.app.ml.highlight_score import rescore_highlights
        highlights = [{"start": 0.0, "end": 10.0, "score": 0.8}]
        result = rescore_highlights(highlights, "/nonexistent.wav")
        assert result[0]["score"] == 0.8  # unchanged on error
