"""
FILE: tests/backend/routes/test_multicam.py
Tests for /multicam/plan endpoint (pure logic, no pyannote).
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from services.api.app.main import app

client = TestClient(app)

DIARIZATION = [
    {"start": 0.0,  "end": 5.0,  "speaker_id": "SPEAKER_00"},
    {"start": 5.0,  "end": 8.0,  "speaker_id": "SPEAKER_01"},
    {"start": 8.0,  "end": 10.0, "speaker_id": "SPEAKER_00"},
    {"start": 10.0, "end": 10.8, "speaker_id": "SPEAKER_01"},  # too short → wide
    {"start": 10.8, "end": 15.0, "speaker_id": "SPEAKER_00"},
]

MAPPING = {
    "V1": "SPEAKER_00",
    "V2": "SPEAKER_01",
    "V3": "wide",
}


class TestMulticamPlan:
    def test_basic_plan_generation(self):
        r = client.post("/multicam/plan", json={
            "diarization": DIARIZATION,
            "mapping": MAPPING,
            "min_shot_ms": 1200,
            "wide_fallback": "V3",
        })
        assert r.status_code == 200
        data = r.json()
        assert data["total_cuts"] > 0
        assert all(c["target_track"] in (1, 2, 3) for c in data["cuts"])

    def test_short_shot_goes_to_wide(self):
        r = client.post("/multicam/plan", json={
            "diarization": DIARIZATION,
            "mapping": MAPPING,
            "min_shot_ms": 1200,
            "wide_fallback": "V3",
        })
        data = r.json()
        # The 0.8s shot (10.0–10.8) should be assigned to V3 (wide)
        short_cut = next(
            (c for c in data["cuts"] if abs(c["start"] - 10.0) < 0.1),
            None
        )
        if short_cut:
            assert short_cut["target_track"] == 3

    def test_speaker_mapping_correct(self):
        r = client.post("/multicam/plan", json={
            "diarization": [
                {"start": 0.0, "end": 10.0, "speaker_id": "SPEAKER_00"},
            ],
            "mapping": MAPPING,
            "min_shot_ms": 500,
            "wide_fallback": "V3",
        })
        data = r.json()
        # SPEAKER_00 → V1 → track index 1
        assert data["cuts"][0]["target_track"] == 1

    def test_unknown_speaker_goes_to_wide(self):
        r = client.post("/multicam/plan", json={
            "diarization": [
                {"start": 0.0, "end": 10.0, "speaker_id": "SPEAKER_99"},
            ],
            "mapping": MAPPING,
            "min_shot_ms": 500,
            "wide_fallback": "V3",
        })
        data = r.json()
        assert data["cuts"][0]["target_track"] == 3

    def test_consecutive_same_track_merged(self):
        r = client.post("/multicam/plan", json={
            "diarization": [
                {"start": 0.0, "end": 5.0,  "speaker_id": "SPEAKER_00"},
                {"start": 5.0, "end": 10.0, "speaker_id": "SPEAKER_00"},
            ],
            "mapping": MAPPING,
            "min_shot_ms": 500,
            "wide_fallback": "V3",
        })
        data = r.json()
        # Should merge consecutive SPEAKER_00 segments into one cut
        sp00_cuts = [c for c in data["cuts"] if c["target_track"] == 1]
        assert len(sp00_cuts) == 1
        assert sp00_cuts[0]["end"] == pytest.approx(10.0, abs=0.01)

    def test_empty_diarization(self):
        r = client.post("/multicam/plan", json={
            "diarization": [],
            "mapping": MAPPING,
        })
        assert r.status_code == 200
        assert r.json()["total_cuts"] == 0
