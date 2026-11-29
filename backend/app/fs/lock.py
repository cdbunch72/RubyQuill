"""Project edit lock (`.rq.lock`) — exclusive per browser tab."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal, Optional

from app.config import Settings, get_settings
from app.fs.atomic import atomic_write_text
from app.fs.paths import resolve_project
from app.uuid7 import uuid7_str


@dataclass
class LockInfo:
    user_id: str
    session_id: str
    tab_id: str
    acquired_at: str
    heartbeat_at: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class LockResult:
    mode: Literal["read_write", "read_only"]
    lock: LockInfo
    owned_by_caller: bool
    message: str
    caller_session_id: str
    caller_tab_id: str


@dataclass
class ForceAcquireResult:
    lock: LockInfo
    previous: Optional[LockInfo]


class LockService:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    def lock_path(self, project_slug: str) -> Path:
        return resolve_project(project_slug, self.settings) / ".rq.lock"

    def read(self, project_slug: str) -> Optional[LockInfo]:
        path = self.lock_path(project_slug)
        if not path.is_file():
            return None
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        return LockInfo(
            user_id=data["user_id"],
            session_id=data["session_id"],
            tab_id=data.get("tab_id") or data["session_id"],
            acquired_at=data["acquired_at"],
            heartbeat_at=data["heartbeat_at"],
        )

    def open_project(
        self,
        user_id: str,
        project_slug: str,
        session_id: Optional[str] = None,
        tab_id: Optional[str] = None,
    ) -> LockResult:
        """Acquire lock if free/stale/same tab; otherwise return read-only.

        Writer identity is ``tab_id`` (one writer only across tabs).
        """
        existing = self.read(project_slug)
        now = _now_iso()
        sid = session_id or uuid7_str()
        tid = tab_id or uuid7_str()

        if existing is None or self._is_stale(existing):
            lock = LockInfo(
                user_id=user_id,
                session_id=sid,
                tab_id=tid,
                acquired_at=now,
                heartbeat_at=now,
            )
            self._write(project_slug, lock)
            return LockResult(
                mode="read_write",
                lock=lock,
                owned_by_caller=True,
                message="Lock acquired",
                caller_session_id=sid,
                caller_tab_id=tid,
            )

        if existing.tab_id == tid:
            existing.heartbeat_at = now
            existing.session_id = sid
            self._write(project_slug, existing)
            return LockResult(
                mode="read_write",
                lock=existing,
                owned_by_caller=True,
                message="Existing tab session resumed",
                caller_session_id=sid,
                caller_tab_id=tid,
            )

        return LockResult(
            mode="read_only",
            lock=existing,
            owned_by_caller=False,
            message="Project locked by another tab",
            caller_session_id=sid,
            caller_tab_id=tid,
        )

    def heartbeat(
        self,
        project_slug: str,
        session_id: str,
        tab_id: Optional[str] = None,
    ) -> LockInfo:
        existing = self.read(project_slug)
        if existing is None:
            raise PermissionError("Cannot heartbeat: session does not hold the lock")
        # Prefer tab_id match; fall back to session_id for older clients
        if tab_id:
            if existing.tab_id != tab_id:
                raise PermissionError(
                    "Cannot heartbeat: tab does not hold the lock"
                )
        elif existing.session_id != session_id and existing.tab_id != session_id:
            raise PermissionError("Cannot heartbeat: session does not hold the lock")
        existing.heartbeat_at = _now_iso()
        if session_id:
            existing.session_id = session_id
        self._write(project_slug, existing)
        return existing

    def force_acquire(
        self,
        user_id: str,
        project_slug: str,
        session_id: Optional[str] = None,
        tab_id: Optional[str] = None,
    ) -> ForceAcquireResult:
        previous = self.read(project_slug)
        now = _now_iso()
        lock = LockInfo(
            user_id=user_id,
            session_id=session_id or uuid7_str(),
            tab_id=tab_id or uuid7_str(),
            acquired_at=now,
            heartbeat_at=now,
        )
        self._write(project_slug, lock)
        return ForceAcquireResult(lock=lock, previous=previous)

    def release(
        self,
        project_slug: str,
        session_id: str,
        tab_id: Optional[str] = None,
    ) -> bool:
        existing = self.read(project_slug)
        if existing is None:
            return True
        if tab_id:
            if existing.tab_id != tab_id:
                return False
        elif existing.session_id != session_id and existing.tab_id != session_id:
            return False
        path = self.lock_path(project_slug)
        try:
            path.unlink()
        except FileNotFoundError:
            pass
        return True

    def _is_stale(self, lock: LockInfo) -> bool:
        try:
            hb = datetime.fromisoformat(lock.heartbeat_at)
        except ValueError:
            return True
        if hb.tzinfo is None:
            hb = hb.replace(tzinfo=timezone.utc)
        age = (datetime.now(timezone.utc) - hb).total_seconds()
        return age > self.settings.lock_stale_seconds

    def _write(self, project_slug: str, lock: LockInfo) -> None:
        path = self.lock_path(project_slug)
        atomic_write_text(
            path,
            json.dumps(lock.to_dict(), indent=2, ensure_ascii=False) + "\n",
        )


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()
