"""
FILE: services/api/app/routes/models.py
Model status + on-demand download endpoint.
"""
from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, BackgroundTasks
from pydantic import BaseModel

from ..config import settings
from ..ml.model_downloader import download_model, list_model_status

logger = logging.getLogger("cutback.models")
router = APIRouter()


class ModelStatus(BaseModel):
    key: str
    description: str
    size_gb: float
    installed: bool
    auto_download: bool


class DownloadRequest(BaseModel):
    model_key: str


@router.get("", response_model=list[ModelStatus])
def get_model_status() -> list[ModelStatus]:
    return [ModelStatus(**m) for m in list_model_status(settings.model_dir)]


@router.post("/download")
def trigger_download(req: DownloadRequest, bg: BackgroundTasks) -> dict:
    bg.add_task(download_model, req.model_key, settings.model_dir)
    return {"status": "queued", "model_key": req.model_key}
