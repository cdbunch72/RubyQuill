"""Git auto-commit helpers for crash-proof project history."""

from __future__ import annotations

import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from app.config import Settings, get_settings
from app.fs.paths import resolve_project


@dataclass
class CommitResult:
    committed: bool
    message: str
    sha: Optional[str] = None


def auto_commit(
    user_id: str,
    project_id: str,
    summary: str = "periodic save",
    settings: Settings | None = None,
) -> CommitResult:
    """Stage all changes and create an auto-checkpoint commit if dirty."""
    root = resolve_project(user_id, project_id, settings or get_settings())
    return commit_project(root, summary=summary, author_user_id=user_id)


def commit_project(
    root: Path,
    summary: str = "periodic save",
    author_user_id: str = "local_admin",
) -> CommitResult:
    if not (root / ".git").exists():
        return CommitResult(committed=False, message="Not a git repository")

    _run(["git", "add", "-A"], root)

    status = _run(["git", "status", "--porcelain"], root)
    if not status.stdout.strip():
        return CommitResult(committed=False, message="Nothing to commit")

    msg = f"Auto-checkpoint: {summary}"
    author = f"{author_user_id} <local@rubyquill.org>"
    _run(
        [
            "git",
            "-c",
            f"user.name={author_user_id}",
            "-c",
            "user.email=local@rubyquill.org",
            "commit",
            f"--author={author}",
            "-m",
            msg,
        ],
        root,
    )
    sha = _run(["git", "rev-parse", "HEAD"], root).stdout.strip()
    return CommitResult(committed=True, message=msg, sha=sha)


def _run(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        cmd,
        cwd=cwd,
        check=True,
        capture_output=True,
        text=True,
    )
