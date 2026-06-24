"""
FILE: services/api/app/ml/model_downloader.py
Downloads large ML models on first run.
Called by the backend on startup; shows progress via a simple console bar.
The Electron tray app can show a loading screen while this runs.
"""
from __future__ import annotations

import logging
import os
from pathlib import Path

logger = logging.getLogger("cutback.downloader")


MODEL_REGISTRY = {
    "whisper_large_v3": {
        "description": "faster-whisper Large v3 (한국어 인식)",
        "size_gb": 3.1,
        "auto_download": True,  # downloaded by faster-whisper at runtime
    },
    "whisper_turbo": {
        "description": "faster-whisper Turbo",
        "size_gb": 1.6,
        "auto_download": True,
    },
    "realesrgan_x2": {
        "description": "Real-ESRGAN ×2 (이미지 업스케일)",
        "size_gb": 0.06,
        "url": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/RealESRGAN_x2plus.pth",
        "dest": "realesrgan/RealESRGAN_x2plus.pth",
        "auto_download": False,
    },
    "realesrgan_x4": {
        "description": "Real-ESRGAN ×4 (이미지 업스케일)",
        "size_gb": 0.06,
        "url": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.3b/RealESRGAN_x4plus.pth",
        "dest": "realesrgan/RealESRGAN_x4plus.pth",
        "auto_download": False,
    },
    "silero_vad": {
        "description": "Silero VAD (음성 감지)",
        "size_gb": 0.001,
        "auto_download": True,  # downloaded by torch.hub at runtime
    },
}


def download_model(model_key: str, model_dir: str) -> bool:
    """
    Download a specific model to model_dir.
    Returns True on success.
    """
    spec = MODEL_REGISTRY.get(model_key)
    if not spec:
        logger.error("Unknown model: %s", model_key)
        return False

    if spec.get("auto_download"):
        logger.info("Model '%s' is auto-downloaded at runtime — skipping", model_key)
        return True

    url  = spec["url"]
    dest = os.path.join(model_dir, spec["dest"])
    os.makedirs(os.path.dirname(dest), exist_ok=True)

    if os.path.exists(dest):
        logger.info("Model '%s' already present at %s", model_key, dest)
        return True

    logger.info("Downloading %s (%.1f GB) → %s", spec["description"], spec["size_gb"], dest)
    return _download_with_progress(url, dest)


def _download_with_progress(url: str, dest: str) -> bool:
    try:
        import urllib.request

        def reporthook(block, block_size, total):
            if total > 0:
                pct = min(100, block * block_size * 100 // total)
                print(f"\r  [{pct:3d}%]", end="", flush=True)

        urllib.request.urlretrieve(url, dest, reporthook)
        print()  # newline after progress
        logger.info("Downloaded: %s", dest)
        return True
    except Exception as e:
        logger.error("Download failed: %s", e)
        return False


def list_model_status(model_dir: str) -> list[dict]:
    """Return status of all models."""
    status = []
    for key, spec in MODEL_REGISTRY.items():
        installed = spec.get("auto_download", False)
        if not installed and "dest" in spec:
            installed = os.path.exists(os.path.join(model_dir, spec["dest"]))
        status.append({
            "key": key,
            "description": spec["description"],
            "size_gb": spec["size_gb"],
            "installed": installed,
            "auto_download": spec.get("auto_download", False),
        })
    return status


def ensure_required_models(model_dir: str) -> None:
    """
    Eagerly download non-auto models that are required for core features.
    Called on backend startup if CUTBACK_PREFETCH_MODELS=1.
    """
    prefetch = os.environ.get("CUTBACK_PREFETCH_MODELS", "0") == "1"
    if not prefetch:
        return

    required = ["realesrgan_x2"]
    for key in required:
        download_model(key, model_dir)
