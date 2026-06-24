"""
FILE: tests/backend/routes/test_silence.py
"""
from __future__ import annotations

import wave
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pytest
from fastapi.testclient import TestClient

from services.api.app.main import app

client = TestClient(app)


@pytest.fixture
def voiced_wav(tmp_path: Path) -> str:
    """WAV with 0.5s silence, 1s tone, 0.5s silence."""
    path = str(tmp_path / "voiced.wav")
    sr = 16000
    silence = np.zeros(int(0.5 * sr), dtype=np.int16)
    tone    = (np.sin(2 * np.pi * 440 * np.arange(sr) / sr) * 32000).astype(np.int16)
    data    = np.concatenate([silence, tone, silence])
    with wave.open(path, "w") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes(data.tobytes())
    return path


class TestSilenceRoute:
    def test_file_not_found(self):
        r = client.post("/silence/detect", json={"wav_path": "/no/such.wav"})
        assert r.status_code == 400

    @patch("services.api.app.routes.silence.detect_voiced_regions")
    @patch("services.api.app.routes.silence.classify_audio_events")
    def test_detects_silence(self, mock_events, mock_vad, voiced_wav):
        # voiced region = [0.5s, 1.5s]
        mock_vad.return_value = [(0.5, 1.5)]
        mock_events.return_value = []

        r = client.post("/silence/detect", json={
            "wav_path": voiced_wav,
            "padding_ms": 0,
            "min_silence_ms": 100,
            "preserve_events": True,
        })
        assert r.status_code == 200
        data = r.json()
        assert data["stats"]["cuts_count"] >= 1
        # First silence should be [0, 0.5]
        cuts = data["cuts"]
        assert any(c["start"] == 0.0 for c in cuts)

    @patch("services.api.app.routes.silence.detect_voiced_regions")
    @patch("services.api.app.routes.silence.classify_audio_events")
    def test_padding_shrinks_cuts(self, mock_events, mock_vad, voiced_wav):
        mock_vad.return_value = [(0.5, 1.5)]
        mock_events.return_value = []

        r = client.post("/silence/detect", json={
            "wav_path": voiced_wav,
            "padding_ms": 200,  # 0.2s padding
            "min_silence_ms": 100,
        })
        assert r.status_code == 200
        # With 0.2s padding on each side, a 0.5s silence becomes 0.1s
        data = r.json()
        for cut in data["cuts"]:
            assert cut["duration"] > 0

    @patch("services.api.app.routes.silence.detect_voiced_regions")
    @patch("services.api.app.routes.silence.classify_audio_events")
    def test_laughter_preserved(self, mock_events, mock_vad, voiced_wav):
        mock_vad.return_value = [(1.0, 2.0)]
        mock_events.return_value = [
            {"start": 0.1, "end": 0.9, "class": "Laughter", "score": 0.85}
        ]

        r = client.post("/silence/detect", json={
            "wav_path": voiced_wav,
            "padding_ms": 0,
            "preserve_events": True,
        })
        assert r.status_code == 200
        data = r.json()
        assert data["stats"]["preserved_count"] >= 1
