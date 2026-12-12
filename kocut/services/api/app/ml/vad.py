"""
FILE: services/api/app/ml/vad.py
Voice Activity Detection using Silero VAD.
Returns list of (start_sec, end_sec) voiced regions.
"""
from __future__ import annotations

import logging
import os
from functools import lru_cache

from ..config import settings

logger = logging.getLogger("cutback.vad")


@lru_cache(maxsize=1)
def _load_silero_model():
    # Imported lazily so that importing this module (and the API routes that
    # depend on it) does not require a full PyTorch install.
    import torch

    model, utils = torch.hub.load(
        repo_or_dir="snakers4/silero-vad",
        model="silero_vad",
        force_reload=False,
        onnx=False,
        trust_repo=True,
    )
    return model, utils


def detect_voiced_regions(
    wav_path: str,
    threshold: float | None = None,
    min_speech_ms: int = 250,
    min_silence_ms: int = 300,
) -> list[tuple[float, float]]:
    """
    Detect voiced regions in a WAV file using Silero VAD.
    Returns list of (start_sec, end_sec) tuples.
    """
    if threshold is None:
        threshold = settings.vad_threshold

    model, utils = _load_silero_model()
    (get_speech_ts, save_audio, read_audio, VADIterator, collect_chunks) = utils

    wav = read_audio(wav_path, sampling_rate=16000)

    speech_timestamps = get_speech_ts(
        wav,
        model,
        threshold=threshold,
        min_speech_duration_ms=min_speech_ms,
        min_silence_duration_ms=min_silence_ms,
        sampling_rate=16000,
    )

    voiced: list[tuple[float, float]] = []
    for ts in speech_timestamps:
        start_s = ts["start"] / 16000.0
        end_s   = ts["end"]   / 16000.0
        voiced.append((round(start_s, 4), round(end_s, 4)))

    logger.info("VAD: %d voiced regions in %s", len(voiced), os.path.basename(wav_path))
    return voiced


def detect_voiced_regions_webrtc(
    wav_path: str,
    aggressiveness: int = 2,
) -> list[tuple[float, float]]:
    """
    Lightweight fallback using webrtcvad.
    aggressiveness: 0–3 (0=least aggressive, 3=most aggressive)
    """
    import wave
    import webrtcvad

    vad = webrtcvad.Vad(aggressiveness)

    voiced: list[tuple[float, float]] = []
    frame_duration_ms = 30  # 10, 20, or 30ms

    with wave.open(wav_path, "rb") as wf:
        sample_rate = wf.getframerate()
        assert sample_rate in (8000, 16000, 32000, 48000), \
            f"webrtcvad requires 8/16/32/48kHz, got {sample_rate}"

        frame_size = int(sample_rate * frame_duration_ms / 1000) * 2  # 16-bit = 2 bytes/sample
        frames = []
        while True:
            chunk = wf.readframes(frame_size // 2)
            if len(chunk) < frame_size:
                break
            frames.append(chunk)

    in_speech = False
    speech_start = 0.0

    for i, frame in enumerate(frames):
        t = i * frame_duration_ms / 1000.0
        is_speech = vad.is_speech(frame, sample_rate)

        if is_speech and not in_speech:
            speech_start = t
            in_speech = True
        elif not is_speech and in_speech:
            voiced.append((round(speech_start, 4), round(t, 4)))
            in_speech = False

    if in_speech:
        voiced.append((round(speech_start, 4), round(len(frames) * frame_duration_ms / 1000.0, 4)))

    return voiced
