"""Append-only NDJSON Write-Ahead Log and checkpoint markers."""

from __future__ import annotations

import json
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

from app.config import Settings, get_settings
from app.fs.paths import resolve_project
from app.uuid7 import uuid7_str


@dataclass
class WalRecovery:
    scene_id: str
    last_checkpoint_id: Optional[str]
    pending_steps: list[dict[str, Any]]
    pending_entries: list[dict[str, Any]]


class WalService:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    def wal_path(self, user_id: str, project_id: str, scene_id: str) -> Path:
        root = resolve_project(user_id, project_id, self.settings)
        wal_dir = root / "_wal"
        wal_dir.mkdir(parents=True, exist_ok=True)
        return wal_dir / f"{scene_id}.ndjson"

    def append_steps(
        self,
        user_id: str,
        project_id: str,
        scene_id: str,
        steps: list[dict[str, Any]],
        parent_checkpoint: Optional[str] = None,
    ) -> dict[str, Any]:
        entry = {
            "ts": int(time.time()),
            "user_id": user_id,
            "type": "steps",
            "parent_checkpoint": parent_checkpoint,
            "steps": steps,
        }
        self._append(user_id, project_id, scene_id, entry)
        return entry

    def append_checkpoint(
        self,
        user_id: str,
        project_id: str,
        scene_id: str,
        checkpoint_id: Optional[str] = None,
    ) -> dict[str, Any]:
        cid = checkpoint_id or uuid7_str()
        entry = {
            "ts": int(time.time()),
            "user_id": user_id,
            "type": "checkpoint",
            "checkpoint_id": cid,
        }
        self._append(user_id, project_id, scene_id, entry)
        return entry

    def read_entries(
        self,
        user_id: str,
        project_id: str,
        scene_id: str,
    ) -> list[dict[str, Any]]:
        path = self.wal_path(user_id, project_id, scene_id)
        if not path.is_file():
            return []
        entries: list[dict[str, Any]] = []
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                entries.append(json.loads(line))
        return entries

    def recovery_payload(
        self,
        user_id: str,
        project_id: str,
        scene_id: str,
        scene_checkpoint_id: Optional[str] = None,
    ) -> WalRecovery:
        """Return trailing steps after the last known checkpoint for crash recovery."""
        entries = self.read_entries(user_id, project_id, scene_id)
        last_cp: Optional[str] = scene_checkpoint_id
        pending: list[dict[str, Any]] = []
        pending_steps: list[dict[str, Any]] = []

        # Find the index after the matching checkpoint (or last checkpoint in WAL).
        start_idx = 0
        if scene_checkpoint_id:
            for i, entry in enumerate(entries):
                if (
                    entry.get("type") == "checkpoint"
                    and entry.get("checkpoint_id") == scene_checkpoint_id
                ):
                    start_idx = i + 1
                    last_cp = scene_checkpoint_id
                    break
            else:
                # Scene claims a checkpoint not in WAL — use last WAL checkpoint.
                start_idx = 0
                last_cp = None

        if last_cp is None:
            for i, entry in enumerate(entries):
                if entry.get("type") == "checkpoint":
                    start_idx = i + 1
                    last_cp = entry.get("checkpoint_id")

        for entry in entries[start_idx:]:
            if entry.get("type") == "checkpoint":
                last_cp = entry.get("checkpoint_id")
                pending.clear()
                pending_steps.clear()
                continue
            if entry.get("type") == "steps":
                pending.append(entry)
                pending_steps.extend(entry.get("steps") or [])

        return WalRecovery(
            scene_id=scene_id,
            last_checkpoint_id=last_cp,
            pending_steps=pending_steps,
            pending_entries=pending,
        )

    def _append(
        self,
        user_id: str,
        project_id: str,
        scene_id: str,
        entry: dict[str, Any],
    ) -> None:
        path = self.wal_path(user_id, project_id, scene_id)
        line = json.dumps(entry, ensure_ascii=False, separators=(",", ":"))
        with open(path, "a", encoding="utf-8", newline="\n") as fh:
            fh.write(line + "\n")
            fh.flush()
            try:
                import os

                os.fsync(fh.fileno())
            except OSError:
                pass
