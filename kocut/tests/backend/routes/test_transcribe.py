"""
FILE: tests/backend/routes/test_transcribe.py
Happy path + edge cases for POST /transcribe
"""
from __future__ import annotations

import json
import os
import wave
from pathlib import Path
from unittest.mock import MagicMock, patch

import numpy as np
import pytest
from fastapi.testclient import TestClient

from services.api.app.main import app

client = TestClient(app)


@pytest.fixture
def sample_wav(tmp_path: Path) -> str:
    """Create a minimal valid 16kHz mono WAV."""
    path = str(tmp_path / "sample.wav")
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        # 3 seconds of silence
        data = np.zeros(16000 * 3, dtype=np.int16)
        wf.writeframes(data.tobytes())
    return path


def fake_transcribe(wav_path, language, vad_filter, word_timestamps, beam_size):
    """Mock faster-whisper output."""
    class FakeWord:
        def __init__(self, start, end, word, probability):
            self.start = start; self.end = end
            self.word = word; self.probability = probability

    class FakeSeg:
        def __init__(self):
            self.start = 0.0; self.end = 2.0; self.text = "안녕하세요"
            self.words = [FakeWord(0.0, 1.0, "안녕", 0.97), FakeWord(1.0, 2.0, "하세요", 0.95)]

    class FakeInfo:
        language = "ko"; duration = 3.0

    return [FakeSeg()], FakeInfo()


class TestTranscribeRoute:
    def test_file_not_found(self):
        r = client.post("/transcribe", json={"wav_path": "/nonexistent/file.wav"})
        assert r.status_code == 400
        assert "not found" in r.json()["detail"].lower()

    @patch("services.api.app.routes.transcribe.get_whisper_model")
    def test_happy_path(self, mock_model, sample_wav):
        mock_instance = MagicMock()
        mock_instance.transcribe.side_effect = fake_transcribe
        mock_model.return_value = mock_instance

        r = client.post("/transcribe", json={
            "wav_path": sample_wav,
            "language": "ko",
            "model": "turbo",
        })
        assert r.status_code == 200
        data = r.json()
        assert "job_id" in data
        assert len(data["segments"]) == 1
        assert data["segments"][0]["text"] == "안녕하세요"
        assert len(data["segments"][0]["words"]) == 2

    @patch("services.api.app.routes.transcribe.get_whisper_model")
    def test_invalid_model_rejected(self, mock_model):
        r = client.post("/transcribe", json={
            "wav_path": "/tmp/test.wav",
            "model": "invalid-model",
        })
        assert r.status_code == 422  # pydantic validation error

    def test_models_endpoint(self):
        r = client.get("/transcribe/models")
        assert r.status_code == 200
        data = r.json()
        assert "models" in data
        assert any(m["id"] == "large-v3" for m in data["models"])
        assert any(m["id"] == "turbo"    for m in data["models"])
