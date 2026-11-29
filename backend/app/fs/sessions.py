"""App-wide session store under XDG data (not per-project)."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from app.app_config import APP_NAME, xdg_data_home
from app.auth import get_current_user
from app.fs.atomic import atomic_write_text
from app.uuid7 import uuid7_str

COOKIE_NAME = "rq_session"


def sessions_root() -> Path:
    root = xdg_data_home() / APP_NAME / "sessions"
    root.mkdir(parents=True, exist_ok=True)
    return root


def session_path(session_id: str) -> Path:
    safe = session_id.replace("/", "_").replace("\\", "_")
    return sessions_root() / f"{safe}.json"


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def read_session(session_id: str) -> Optional[dict[str, Any]]:
    path = session_path(session_id)
    if not path.is_file():
        return None
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def write_session(data: dict[str, Any]) -> dict[str, Any]:
    sid = data["session_id"]
    atomic_write_text(
        session_path(sid),
        json.dumps(data, indent=2, ensure_ascii=False) + "\n",
    )
    return data


def ensure_session(
    session_id: Optional[str] = None,
    *,
    user_id: Optional[str] = None,
) -> dict[str, Any]:
    """Return existing session or create a new one; refresh last_seen_at."""
    user = user_id or get_current_user()["id"]
    now = _now_iso()
    if session_id:
        existing = read_session(session_id)
        if existing is not None:
            existing["last_seen_at"] = now
            existing["user_id"] = existing.get("user_id") or user
            return write_session(existing)

    sid = uuid7_str()
    doc = {
        "session_id": sid,
        "user_id": user,
        "created_at": now,
        "last_seen_at": now,
        "active_tab_id": None,
        "open_project_slug": None,
    }
    return write_session(doc)


def touch_session(
    session_id: str,
    *,
    active_tab_id: Optional[str] = None,
    open_project_slug: Optional[str] = None,
    clear_project: bool = False,
) -> dict[str, Any]:
    doc = read_session(session_id)
    if doc is None:
        doc = ensure_session(session_id)
    doc["last_seen_at"] = _now_iso()
    if active_tab_id is not None:
        doc["active_tab_id"] = active_tab_id
    if clear_project:
        doc["open_project_slug"] = None
    elif open_project_slug is not None:
        doc["open_project_slug"] = open_project_slug
    return write_session(doc)
