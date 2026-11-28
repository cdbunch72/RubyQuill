"""Session-cookie lock file (`.rq.lock`) management."""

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


@dataclass
class ForceAcquireResult:
    lock: LockInfo
    previous: Optional[LockInfo]


class LockService:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    def lock_path(self, user_id: str, project_id: str) -> Path:
        return resolve_project(user_id, project_id, self.settings) / ".rq.lock"

    def read(self, user_id: str, project_id: str) -> Optional[LockInfo]:
        path = self.lock_path(user_id, project_id)
        if not path.is_file():
            return None
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        return LockInfo(
            user_id=data["user_id"],
            session_id=data["session_id"],
            acquired_at=data["acquired_at"],
            heartbeat_at=data["heartbeat_at"],
        )

    def open_project(
        self,
        user_id: str,
        project_id: str,
        session_id: Optional[str] = None,
    ) -> LockResult:
        """Acquire lock if free/stale/same session; otherwise return read-only."""
        existing = self.read(user_id, project_id)
        now = _now_iso()
        sid = session_id or uuid7_str()

        if existing is None or self._is_stale(existing):
            lock = LockInfo(
                user_id=user_id,
                session_id=sid,
                acquired_at=now,
                heartbeat_at=now,
            )
            self._write(user_id, project_id, lock)
            return LockResult(
                mode="read_write",
                lock=lock,
                owned_by_caller=True,
                message="Lock acquired",
            )

        if existing.session_id == sid:
            existing.heartbeat_at = now
            self._write(user_id, project_id, existing)
            return LockResult(
                mode="read_write",
                lock=existing,
                owned_by_caller=True,
                message="Existing session resumed",
            )

        return LockResult(
            mode="read_only",
            lock=existing,
            owned_by_caller=False,
            message="Project locked by another session",
        )

    def heartbeat(self, user_id: str, project_id: str, session_id: str) -> LockInfo:
        existing = self.read(user_id, project_id)
        if existing is None or existing.session_id != session_id:
            raise PermissionError("Cannot heartbeat: session does not hold the lock")
        existing.heartbeat_at = _now_iso()
        self._write(user_id, project_id, existing)
        return existing

    def force_acquire(
        self,
        user_id: str,
        project_id: str,
        session_id: Optional[str] = None,
    ) -> ForceAcquireResult:
        previous = self.read(user_id, project_id)
        now = _now_iso()
        lock = LockInfo(
            user_id=user_id,
            session_id=session_id or uuid7_str(),
            acquired_at=now,
            heartbeat_at=now,
        )
        self._write(user_id, project_id, lock)
        return ForceAcquireResult(lock=lock, previous=previous)

    def release(self, user_id: str, project_id: str, session_id: str) -> bool:
        existing = self.read(user_id, project_id)
        if existing is None:
            return True
        if existing.session_id != session_id:
            return False
        path = self.lock_path(user_id, project_id)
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

    def _write(self, user_id: str, project_id: str, lock: LockInfo) -> None:
        path = self.lock_path(user_id, project_id)
        atomic_write_text(
            path,
            json.dumps(lock.to_dict(), indent=2, ensure_ascii=False) + "\n",
        )


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()
