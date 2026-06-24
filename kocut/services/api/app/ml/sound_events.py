"""
FILE: services/api/app/ml/sound_events.py
Sound event classification using YAMNet (TensorFlow Hub).
Used to preserve laughter, applause, etc. during silence removal.
"""
from __future__ import annotations

import logging
import os
from functools import lru_cache
from typing import NamedTuple

import numpy as np

logger = logging.getLogger("cutback.sound_events")


class SoundEvent(NamedTuple):
    start: float
    end: float
    cls: str
    score: float


# YAMNet class names we care about (indices in the 521-class list)
PRESERVE_CLASSES = {
    "Laughter", "Giggle", "Chuckle, chortle", "Snicker",
    "Applause", "Clapping", "Cheering", "Crowd",
    "Gasp", "Exclamation",
}


@lru_cache(maxsize=1)
def _load_yamnet():
    import tensorflow_hub as hub
    logger.info("Loading YAMNet from TF Hub…")
    model = hub.load("https://tfhub.dev/google/yamnet/1")
    # Load class names
    class_map_path = model.class_map_path().numpy().decode()
    import csv
    class_names = []
    with open(class_map_path) as f:
        reader = csv.DictReader(f)
        for row in reader:
            class_names.append(row["display_name"])
    return model, class_names


def classify_audio_events(
    wav_path: str,
    window_s: float = 1.0,
    hop_s: float = 0.5,
    min_score: float = 0.3,
) -> list[dict]:
    """
    Classify sound events in a WAV file using YAMNet.
    Returns list of { start, end, class, score } dicts.
    """
    try:
        import tensorflow as tf
        model, class_names = _load_yamnet()
    except ImportError:
        logger.warning("TensorFlow/YAMNet not available — skipping sound classification")
        return []

    # Load audio as float32 mono 16kHz
    wav = _load_audio_16k(wav_path)
    sr = 16000
    total_samples = len(wav)
    hop_samples = int(hop_s * sr)
    win_samples = int(window_s * sr)

    events: list[dict] = []

    for offset in range(0, total_samples - win_samples, hop_samples):
        chunk = wav[offset: offset + win_samples]
        t_start = offset / sr
        t_end = (offset + win_samples) / sr

        # YAMNet expects 1D float32 waveform at 16kHz
        scores, embeddings, spectrogram = model(chunk)
        mean_scores = tf.reduce_mean(scores, axis=0).numpy()

        top_idx = int(np.argmax(mean_scores))
        top_score = float(mean_scores[top_idx])
        top_class = class_names[top_idx] if top_idx < len(class_names) else "Unknown"

        if top_score >= min_score and top_class in PRESERVE_CLASSES:
            events.append({
                "start": round(t_start, 3),
                "end": round(t_end, 3),
                "class": top_class,
                "score": round(top_score, 4),
            })

    # Merge overlapping events of same class
    events = _merge_events(events)
    logger.info("Sound events: %d preserve-worthy events in %s",
                len(events), os.path.basename(wav_path))
    return events


def _load_audio_16k(wav_path: str) -> "np.ndarray":
    import wave
    import numpy as np
    with wave.open(wav_path, "rb") as wf:
        n_channels = wf.getnchannels()
        sampwidth  = wf.getsampwidth()
        framerate  = wf.getframerate()
        n_frames   = wf.getnframes()
        raw = wf.readframes(n_frames)

    dtype = np.int16 if sampwidth == 2 else np.int32
    audio = np.frombuffer(raw, dtype=dtype).astype(np.float32)
    if n_channels > 1:
        audio = audio.reshape(-1, n_channels).mean(axis=1)
    audio /= np.iinfo(dtype).max

    # Resample to 16kHz if needed
    if framerate != 16000:
        from scipy.signal import resample_poly
        from math import gcd
        g = gcd(16000, framerate)
        audio = resample_poly(audio, 16000 // g, framerate // g)

    return audio.astype(np.float32)


def _merge_events(events: list[dict]) -> list[dict]:
    if not events:
        return events
    merged = [events[0].copy()]
    for ev in events[1:]:
        prev = merged[-1]
        if ev["class"] == prev["class"] and ev["start"] <= prev["end"] + 0.1:
            merged[-1]["end"] = ev["end"]
            merged[-1]["score"] = max(prev["score"], ev["score"])
        else:
            merged.append(ev.copy())
    return merged
