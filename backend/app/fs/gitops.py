"""Git auto-commit helpers for crash-proof project history (Dulwich)."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from dulwich import porcelain

from app.config import Settings, get_settings
from app.fs.paths import resolve_project

_AUTHOR_EMAIL = "local@rubyquill.org"


@dataclass
class CommitResult:
    committed: bool
    message: str
    sha: Optional[str] = None


def _identity(user_id: str) -> bytes:
    return f"{user_id} <{_AUTHOR_EMAIL}>".encode("utf-8")


def _is_dirty(status: porcelain.GitStatus) -> bool:
    staged = status.staged
    return bool(staged.get("add") or staged.get("delete") or staged.get("modify"))


def init_project_repo(
    root: Path,
    *,
    author_user_id: str = "local_admin",
) -> str:
    """Initialize a git repo, stage all files, and create the initial commit.

    Returns the commit SHA (hex).
    """
    path = str(root)
    porcelain.init(path)
    porcelain.add(path)
    identity = _identity(author_user_id)
    sha = porcelain.commit(
        path,
        message=b"Initial RubyQuill project",
        author=identity,
        committer=identity,
    )
    return sha.decode("ascii")


def auto_commit(
    user_id: str,
    project_slug: str,
    summary: str = "periodic save",
    settings: Settings | None = None,
) -> CommitResult:
    """Stage all changes and create an auto-checkpoint commit if dirty."""
    root = resolve_project(project_slug, settings or get_settings())
    return commit_project(root, summary=summary, author_user_id=user_id)


def commit_project(
    root: Path,
    summary: str = "periodic save",
    author_user_id: str = "local_admin",
) -> CommitResult:
    if not (root / ".git").exists():
        return CommitResult(committed=False, message="Not a git repository")

    path = str(root)
    porcelain.add(path)
    status = porcelain.status(path)
    if not _is_dirty(status):
        return CommitResult(committed=False, message="Nothing to commit")

    msg = f"Auto-checkpoint: {summary}"
    identity = _identity(author_user_id)
    sha = porcelain.commit(
        path,
        message=msg.encode("utf-8"),
        author=identity,
        committer=identity,
    )
    return CommitResult(committed=True, message=msg, sha=sha.decode("ascii"))
