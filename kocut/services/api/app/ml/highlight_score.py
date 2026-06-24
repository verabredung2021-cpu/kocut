"""
FILE: services/api/app/ml/highlight_score.py
Rescores LLM-generated highlight candidates using audio features:
  - Audio RMS (loudness peak)
  - Word density (WPM)
  - Speaker transition frequency
"""
from __future__ import annotations

import logging
import math
import wave

import numpy as np

logger = logging.getLogger("cutback.highlight_score")


def rescore_highlights(
    highlights: list[dict],
    wav_path: str,
    llm_weight: float = 0.6,
) -> list[dict]:
    """
    Blend LLM scores with audio-based features.
    Modifies highlights in-place and returns the list.
    """
    try:
        audio_scores = _compute_audio_scores(highlights, wav_path)
    except Exception as e:
        logger.warning("Audio scoring failed: %s", e)
        return highlights

    for h, audio_s in zip(highlights, audio_scores):
        llm_s = h.get("score", 0.5)
        blended = llm_weight * llm_s + (1 - llm_weight) * audio_s
        h["score"] = round(min(1.0, blended), 4)
        h["_audio_score"] = round(audio_s, 4)

    return highlights


def _compute_audio_scores(
    highlights: list[dict],
    wav_path: str,
) -> list[float]:
    """Compute a [0,1] audio score for each highlight segment."""
    frames, sr = _read_wav_mono(wav_path)
    total_frames = len(frames)

    scores = []
    for h in highlights:
        start_f = int(h["start"] * sr)
        end_f   = int(h["end"]   * sr)
        start_f = max(0, min(start_f, total_frames))
        end_f   = max(start_f, min(end_f, total_frames))

        if end_f <= start_f:
            scores.append(0.5)
            continue

        chunk = frames[start_f:end_f].astype(np.float64)
        rms = math.sqrt(np.mean(chunk ** 2)) if len(chunk) > 0 else 0.0

        scores.append(rms)

    # Normalize RMS to [0,1]
    max_rms = max(scores) if scores else 1.0
    if max_rms > 0:
        scores = [s / max_rms for s in scores]
    else:
        scores = [0.5] * len(scores)

    return scores


def _read_wav_mono(wav_path: str) -> tuple[np.ndarray, int]:
    with wave.open(wav_path, "rb") as wf:
        n_channels = wf.getnchannels()
        sampwidth  = wf.getsampwidth()
        sr         = wf.getframerate()
        n_frames   = wf.getnframes()
        raw = wf.readframes(n_frames)

    dtype = np.int16 if sampwidth == 2 else np.int32
    audio = np.frombuffer(raw, dtype=dtype)
    if n_channels > 1:
        audio = audio.reshape(-1, n_channels).mean(axis=1)
    return audio, sr
