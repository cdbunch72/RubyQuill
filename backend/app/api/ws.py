"""WebSocket endpoints for lock heartbeats and WAL step streaming."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.auth import get_current_user
from app.fs.lock import LockService
from app.fs.paths import normalize_api_slug
from app.fs.scenes import SceneService

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/projects/{slug}")
async def project_socket(websocket: WebSocket, slug: str) -> None:
    """Protocol (JSON messages):

    Client -> Server:
      {"type": "hello", "session_id": "..."}
      {"type": "heartbeat", "session_id": "..."}
      {"type": "wal_steps", "scene_id": "...", "steps": [...], "parent_checkpoint": "..."}
      {"type": "checkpoint", "scene_id": "...", "body_html": "...", "title": "..."}

    Server -> Client:
      {"type": "hello_ack", ...}
      {"type": "heartbeat_ack", ...}
      {"type": "wal_ack", ...}
      {"type": "checkpoint_ack", ...}
      {"type": "error", "message": "..."}
    """
    await websocket.accept()
    user = get_current_user()
    locks = LockService()
    scenes = SceneService()

    try:
        project_slug = normalize_api_slug(slug)
    except ValueError as exc:
        await _send(websocket, {"type": "error", "message": str(exc)})
        await websocket.close()
        return

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await _send(websocket, {"type": "error", "message": "Invalid JSON"})
                continue

            mtype = msg.get("type")
            try:
                if mtype == "hello":
                    result = locks.open_project(
                        user["id"], project_slug, msg.get("session_id")
                    )
                    await _send(
                        websocket,
                        {
                            "type": "hello_ack",
                            "mode": result.mode,
                            "owned_by_caller": result.owned_by_caller,
                            "message": result.message,
                            "lock": result.lock.to_dict(),
                        },
                    )
                elif mtype == "heartbeat":
                    lock = locks.heartbeat(project_slug, msg["session_id"])
                    await _send(
                        websocket,
                        {"type": "heartbeat_ack", "lock": lock.to_dict()},
                    )
                elif mtype == "wal_steps":
                    if not msg.get("scene_id"):
                        raise ValueError("scene_id required")
                    entry = scenes.append_steps(
                        user["id"],
                        project_slug,
                        msg["scene_id"],
                        steps=msg.get("steps") or [],
                        parent_checkpoint=msg.get("parent_checkpoint"),
                    )
                    await _send(websocket, {"type": "wal_ack", "entry": entry})
                elif mtype == "checkpoint":
                    if not msg.get("scene_id"):
                        raise ValueError("scene_id required")
                    result = scenes.checkpoint(
                        user["id"],
                        project_slug,
                        msg["scene_id"],
                        body_html=msg.get("body_html", ""),
                        title=msg.get("title"),
                        git_commit=bool(msg.get("git_commit", False)),
                        summary=msg.get("summary", "ws checkpoint"),
                    )
                    await _send(
                        websocket, {"type": "checkpoint_ack", "result": result}
                    )
                else:
                    await _send(
                        websocket,
                        {"type": "error", "message": f"Unknown type: {mtype}"},
                    )
            except (PermissionError, FileNotFoundError, KeyError, ValueError) as exc:
                await _send(websocket, {"type": "error", "message": str(exc)})
    except WebSocketDisconnect:
        return


async def _send(websocket: WebSocket, payload: dict[str, Any]) -> None:
    await websocket.send_text(json.dumps(payload))
