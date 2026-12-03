"""WebSocket endpoints for lock heartbeats and WAL step streaming."""

from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.auth import get_current_user
from app.compile.hub import subscribe, unsubscribe
from app.fs.lock import LockService
from app.fs.paths import normalize_api_slug
from app.fs.scenes import SceneService

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/projects/{slug}")
async def project_socket(websocket: WebSocket, slug: str) -> None:
    """Protocol (JSON messages):

    Client -> Server:
      {"type": "hello", "session_id": "...", "tab_id": "..."}
      {"type": "heartbeat", "session_id": "...", "tab_id": "..."}
      {"type": "wal_steps", "scene_id": "...", "steps": [...], "parent_checkpoint": "..."}
      {"type": "checkpoint", "scene_id": "...", "body_html": "...", "title": "..."}

    Server -> Client:
      {"type": "hello_ack", ...}
      {"type": "heartbeat_ack", ...}
      {"type": "wal_ack", ...}
      {"type": "checkpoint_ack", ...}
      {"type": "compile_progress", "job_id", "status", "percent", "message", ...}
      {"type": "error", "message": "..."}
      {"type": "lock_lost", ...}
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

    outbound: asyncio.Queue[dict[str, Any]] = asyncio.Queue()

    def _on_compile(payload: dict[str, Any]) -> None:
        outbound.put_nowait(payload)

    subscribe(project_slug, _on_compile)

    async def _reader() -> None:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await outbound.put({"type": "error", "message": "Invalid JSON"})
                continue
            mtype = msg.get("type")
            try:
                if mtype == "hello":
                    sid = msg.get("session_id")
                    tid = msg.get("tab_id")
                    existing = locks.read(project_slug)
                    if existing is not None and tid and existing.tab_id == tid:
                        result = locks.open_project(
                            user["id"],
                            project_slug,
                            session_id=sid,
                            tab_id=tid,
                        )
                        await outbound.put(
                            {
                                "type": "hello_ack",
                                "mode": result.mode,
                                "owned_by_caller": result.owned_by_caller,
                                "message": result.message,
                                "lock": result.lock.to_dict(),
                                "caller_session_id": result.caller_session_id,
                                "caller_tab_id": result.caller_tab_id,
                            }
                        )
                    else:
                        await outbound.put(
                            {
                                "type": "hello_ack",
                                "mode": "read_only"
                                if existing is not None
                                else "read_write",
                                "owned_by_caller": False,
                                "message": "Hello acknowledged without lock refresh",
                                "lock": existing.to_dict() if existing else None,
                                "caller_session_id": sid,
                                "caller_tab_id": tid,
                            }
                        )
                elif mtype == "heartbeat":
                    try:
                        lock = locks.heartbeat(
                            project_slug,
                            msg["session_id"],
                            tab_id=msg.get("tab_id"),
                        )
                        await outbound.put(
                            {"type": "heartbeat_ack", "lock": lock.to_dict()}
                        )
                    except PermissionError as exc:
                        holder = locks.read(project_slug)
                        await outbound.put(
                            {
                                "type": "lock_lost",
                                "message": str(exc),
                                "lock": holder.to_dict() if holder else None,
                            }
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
                    await outbound.put({"type": "wal_ack", "entry": entry})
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
                    await outbound.put({"type": "checkpoint_ack", "result": result})
                else:
                    await outbound.put(
                        {"type": "error", "message": f"Unknown type: {mtype}"}
                    )
            except (PermissionError, FileNotFoundError, KeyError, ValueError) as exc:
                await outbound.put({"type": "error", "message": str(exc)})

    reader_task = asyncio.create_task(_reader())
    try:
        while True:
            get_task = asyncio.create_task(outbound.get())
            done, pending = await asyncio.wait(
                {reader_task, get_task},
                return_when=asyncio.FIRST_COMPLETED,
            )
            for task in pending:
                task.cancel()
            if reader_task in done:
                exc = reader_task.exception()
                if isinstance(exc, WebSocketDisconnect):
                    return
                if exc:
                    raise exc
                return
            payload = get_task.result()
            await _send(websocket, payload)
    except WebSocketDisconnect:
        return
    finally:
        unsubscribe(project_slug, _on_compile)
        reader_task.cancel()
        try:
            await reader_task
        except (asyncio.CancelledError, WebSocketDisconnect):
            pass


async def _send(websocket: WebSocket, payload: dict[str, Any]) -> None:
    await websocket.send_text(json.dumps(payload))
