"""
FILE: services/api/app/routes/stock.py
Stock asset search — aggregates Pexels (photos/videos) + Giphy (GIFs).
"""
from __future__ import annotations

import logging
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from ..config import settings

logger = logging.getLogger("cutback.stock")
router = APIRouter()

PEXELS_API = "https://api.pexels.com/v1"
PEXELS_VIDEO_API = "https://api.pexels.com/videos"
GIPHY_API = "https://api.giphy.com/v1/gifs"


class StockAsset(BaseModel):
    id: str
    source: Literal["pexels_photo", "pexels_video", "giphy"]
    thumbnail_url: str
    download_url: str
    width: int
    height: int
    title: str
    duration_s: float | None = None


class StockSearchResponse(BaseModel):
    results: list[StockAsset]
    total: int
    page: int
    per_page: int


@router.get("/search", response_model=StockSearchResponse)
async def search_stock(
    q: str = Query(..., min_length=1),
    source: str = Query(default="all", pattern="^(all|pexels|giphy)$"),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=80),
) -> StockSearchResponse:
    results: list[StockAsset] = []

    async with httpx.AsyncClient(timeout=10.0) as client:
        tasks = []

        if source in ("all", "pexels"):
            pexels_key = settings.get_pexels_key()
            if pexels_key:
                tasks.append(_search_pexels_photos(client, q, page, per_page // 2, pexels_key))
                tasks.append(_search_pexels_videos(client, q, page, per_page // 4, pexels_key))

        if source in ("all", "giphy"):
            giphy_key = settings.get_giphy_key()
            if giphy_key:
                tasks.append(_search_giphy(client, q, page, per_page // 4, giphy_key))

        import asyncio
        results_nested = await asyncio.gather(*tasks, return_exceptions=True)

        for r in results_nested:
            if isinstance(r, list):
                results.extend(r)

    return StockSearchResponse(
        results=results,
        total=len(results),
        page=page,
        per_page=per_page,
    )


async def _search_pexels_photos(
    client: httpx.AsyncClient, q: str, page: int, per_page: int, api_key: str
) -> list[StockAsset]:
    try:
        r = await client.get(
            f"{PEXELS_API}/search",
            params={"query": q, "page": page, "per_page": per_page},
            headers={"Authorization": api_key},
        )
        r.raise_for_status()
        data = r.json()
        assets = []
        for photo in data.get("photos", []):
            assets.append(StockAsset(
                id=f"pexels_p_{photo['id']}",
                source="pexels_photo",
                thumbnail_url=photo["src"]["medium"],
                download_url=photo["src"]["original"],
                width=photo["width"],
                height=photo["height"],
                title=photo.get("alt", f"Photo by {photo.get('photographer', '')}"),
            ))
        return assets
    except Exception as e:
        logger.warning("Pexels photos search failed: %s", e)
        return []


async def _search_pexels_videos(
    client: httpx.AsyncClient, q: str, page: int, per_page: int, api_key: str
) -> list[StockAsset]:
    try:
        r = await client.get(
            f"{PEXELS_VIDEO_API}/search",
            params={"query": q, "page": page, "per_page": per_page},
            headers={"Authorization": api_key},
        )
        r.raise_for_status()
        data = r.json()
        assets = []
        for video in data.get("videos", []):
            # Pick best quality video file
            files = sorted(video.get("video_files", []),
                           key=lambda f: f.get("width", 0), reverse=True)
            if not files:
                continue
            best = files[0]
            thumb = video.get("image", "")
            assets.append(StockAsset(
                id=f"pexels_v_{video['id']}",
                source="pexels_video",
                thumbnail_url=thumb,
                download_url=best["link"],
                width=best.get("width", video.get("width", 0)),
                height=best.get("height", video.get("height", 0)),
                title=f"Video by {video.get('user', {}).get('name', '')}",
                duration_s=float(video.get("duration", 0)),
            ))
        return assets
    except Exception as e:
        logger.warning("Pexels videos search failed: %s", e)
        return []


async def _search_giphy(
    client: httpx.AsyncClient, q: str, page: int, per_page: int, api_key: str
) -> list[StockAsset]:
    try:
        r = await client.get(
            f"{GIPHY_API}/search",
            params={
                "api_key": api_key,
                "q": q,
                "limit": per_page,
                "offset": (page - 1) * per_page,
                "rating": "g",
            },
        )
        r.raise_for_status()
        data = r.json()
        assets = []
        for gif in data.get("data", []):
            images = gif.get("images", {})
            original = images.get("original", {})
            preview = images.get("preview_gif", {})
            assets.append(StockAsset(
                id=f"giphy_{gif['id']}",
                source="giphy",
                thumbnail_url=preview.get("url", original.get("url", "")),
                download_url=original.get("url", ""),
                width=int(original.get("width", 480)),
                height=int(original.get("height", 270)),
                title=gif.get("title", "GIF"),
            ))
        return assets
    except Exception as e:
        logger.warning("Giphy search failed: %s", e)
        return []
