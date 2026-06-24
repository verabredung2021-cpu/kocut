"""
FILE: services/api/app/ws_hub.py
WebSocket job hub — clients subscribe to job_id and receive streamed updates.
"""
from __future__ import annotations

import asyncio
import json
import logging
from collections import defaultdict
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

logger = logging.getLogger("cutback.ws")
router = APIRouter()

# job_id → list of connected WebSockets
_subscribers: dict[str, list[WebSocket]] = defaultdict(list)


@router.websocket("/ws/jobs/{job_id}")
async def job_websocket(ws: WebSocket, job_id: str) -> None:
    await ws.accept()
    _subscribers[job_id].append(ws)
    logger.info("WS client connected for job %s", job_id)
    try:
        while True:
            # Keep alive — client can send "ping"
            data = await ws.receive_text()
            if data == "ping":
                await ws.send_text(json.dumps({"type": "pong"}))
    except WebSocketDisconnect:
        _subscribers[job_id].remove(ws)
        logger.info("WS client disconnected from job %s", job_id)


async def broadcast(job_id: str, payload: dict[str, Any]) -> None:
    """Broadcast a JSON payload to all subscribers of job_id."""
    dead: list[WebSocket] = []
    for ws in _subscribers.get(job_id, []):
        try:
            await ws.send_text(json.dumps(payload))
        except Exception:
            dead.append(ws)
    for ws in dead:
        _subscribers[job_id].remove(ws)


async def stream_segments(job_id: str, segments: list[dict]) -> None:
    """Convenience: stream transcription segments one by one."""
    for i, seg in enumerate(segments):
        await broadcast(job_id, {
            "type": "segment",
            "index": i,
            "total": len(segments),
            "segment": seg,
        })
        await asyncio.sleep(0)  # yield

    await broadcast(job_id, {"type": "done", "total": len(segments)})
