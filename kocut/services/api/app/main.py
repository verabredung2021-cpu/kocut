"""
FILE: services/api/app/main.py
KoCut FastAPI entry point.
"""
from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .routes import transcribe, transcribe_sequence, transcribe_ext, silence, multicam, image, stock, highlights, models
from .ws_hub import router as ws_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s — %(message)s")
logger = logging.getLogger("kocut")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("KoCut API starting on port %d", settings.port)
    os.makedirs(settings.output_dir, exist_ok=True)
    os.makedirs(settings.cache_dir, exist_ok=True)
    os.makedirs(settings.model_dir, exist_ok=True)
    try:
        from .ml.model_downloader import ensure_required_models
        ensure_required_models(settings.model_dir)
    except Exception as exc:
        logger.warning("Model preflight skipped: %s", exc)
    yield
    logger.info("KoCut API shutting down")


app = FastAPI(title="KoCut API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

app.include_router(transcribe.router, prefix="/transcribe", tags=["transcribe"])
app.include_router(transcribe_sequence.router, prefix="/transcribe", tags=["transcribe"])
app.include_router(transcribe_ext.router, prefix="/transcribe", tags=["transcribe"])
app.include_router(silence.router, prefix="/silence", tags=["silence"])
app.include_router(multicam.router, prefix="/multicam", tags=["multicam"])
app.include_router(image.router, prefix="/image", tags=["image"])
app.include_router(stock.router, prefix="/stock", tags=["stock"])
app.include_router(highlights.router, prefix="/highlights", tags=["highlights"])
app.include_router(models.router, prefix="/models", tags=["models"])
app.include_router(ws_router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "name": "KoCut", "version": "1.0.0"}


@app.post("/settings")
def update_settings(body: dict) -> dict:
    try:
        import keyring
        for field in ("anthropic_api_key", "pexels_api_key", "giphy_api_key"):
            if body.get(field):
                keyring.set_password("kocut", field, body[field])
        for k, v in body.items():
            if hasattr(settings, k):
                setattr(settings, k, v)
    except Exception as e:
        logger.warning("Settings update error: %s", e)
    return {"status": "ok"}


@app.get("/logs")
def get_logs() -> str:
    log_file = os.path.join(settings.cache_dir, "kocut.log")
    if os.path.exists(log_file):
        with open(log_file, "r", encoding="utf-8") as f:
            return f.read()[-10000:]
    return ""


@app.delete("/cache/clear")
def clear_cache() -> dict:
    import shutil
    shutil.rmtree(settings.cache_dir, ignore_errors=True)
    os.makedirs(settings.cache_dir, exist_ok=True)
    return {"status": "cleared"}


if __name__ == "__main__":
    uvicorn.run("app.main:app", host="127.0.0.1", port=settings.port, reload=True)
