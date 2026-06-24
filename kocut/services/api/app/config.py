"""
FILE: services/api/app/config.py
KoCut settings. Reads KOCUT_* environment variables.
"""
from __future__ import annotations

import os
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="KOCUT_", case_sensitive=False)

    port: int = 7860
    api_url: str = "http://127.0.0.1:7860"

    output_dir: str = str(Path.home() / ".kocut" / "outputs")
    cache_dir: str = str(Path.home() / ".kocut" / "cache")
    model_dir: str = str(Path.home() / ".kocut" / "models")

    anthropic_api_key: str = ""
    pexels_api_key: str = ""
    giphy_api_key: str = ""

    whisper_model: str = "large-v3"
    vad_model: str = "silero"
    vad_threshold: float = 0.5
    use_gpu: bool = True
    device: str = "cuda"

    def get_anthropic_key(self) -> str:
        if self.anthropic_api_key:
            return self.anthropic_api_key
        try:
            import keyring
            return keyring.get_password("kocut", "anthropic_api_key") or keyring.get_password("cutback", "anthropic_api_key") or ""
        except Exception:
            return os.environ.get("CUTBACK_ANTHROPIC_API_KEY", "")

    def get_pexels_key(self) -> str:
        if self.pexels_api_key:
            return self.pexels_api_key
        try:
            import keyring
            return keyring.get_password("kocut", "pexels_api_key") or keyring.get_password("cutback", "pexels_api_key") or ""
        except Exception:
            return os.environ.get("CUTBACK_PEXELS_API_KEY", "")

    def get_giphy_key(self) -> str:
        if self.giphy_api_key:
            return self.giphy_api_key
        try:
            import keyring
            return keyring.get_password("kocut", "giphy_api_key") or keyring.get_password("cutback", "giphy_api_key") or ""
        except Exception:
            return os.environ.get("CUTBACK_GIPHY_API_KEY", "")


settings = Settings()
