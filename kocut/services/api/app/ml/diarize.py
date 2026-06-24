"""
FILE: services/api/app/ml/diarize.py
Speaker diarization using pyannote.audio 3.x.
Requires HuggingFace token with pyannote access.
"""
from __future__ import annotations

import logging
import os
from functools import lru_cache

logger = logging.getLogger("cutback.diarize")


@lru_cache(maxsize=1)
def _load_pipeline():
    from pyannote.audio import Pipeline
    import torch

    hf_token = os.environ.get("HF_TOKEN", "")
    if not hf_token:
        logger.warning("HF_TOKEN not set — diarization model may fail to load")

    pipeline = Pipeline.from_pretrained(
        "pyannote/speaker-diarization-3.1",
        use_auth_token=hf_token or None,
    )

    device = "cuda" if torch.cuda.is_available() else "cpu"
    pipeline.to(torch.device(device))
    logger.info("Loaded pyannote speaker-diarization-3.1 on %s", device)
    return pipeline


def run_diarization(
    wav_path: str,
    num_speakers: int | None = None,
) -> dict:
    """
    Run speaker diarization on a WAV file.
    Returns { segments: [...], speakers: [...], duration: float }
    """
    pipeline = _load_pipeline()

    kwargs: dict = {}
    if num_speakers:
        kwargs["num_speakers"] = num_speakers

    diarization = pipeline(wav_path, **kwargs)

    segments = []
    speaker_set: set[str] = set()

    for turn, _, speaker in diarization.itertracks(yield_label=True):
        speaker_set.add(speaker)
        segments.append({
            "start": round(turn.start, 4),
            "end":   round(turn.end,   4),
            "speaker_id": speaker,
        })

    # Sort chronologically
    segments.sort(key=lambda s: s["start"])

    # Duration from last segment
    duration = segments[-1]["end"] if segments else 0.0

    logger.info("Diarization: %d speakers, %d segments, %.1fs",
                len(speaker_set), len(segments), duration)

    return {
        "segments": segments,
        "speakers": sorted(speaker_set),
        "duration": round(duration, 2),
    }
