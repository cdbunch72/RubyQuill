"""Application configuration."""

from __future__ import annotations

from pathlib import Path
from functools import lru_cache

from pydantic import BaseModel, Field


# Repo root: backend/app/config.py -> parents[2]
REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_WORKSPACES = REPO_ROOT / "workspaces"
DEFAULT_USER_ID = "local_admin"


class Settings(BaseModel):
    """Runtime settings for the local RubyQuill server."""

    workspaces_root: Path = Field(default_factory=lambda: DEFAULT_WORKSPACES)
    default_user_id: str = DEFAULT_USER_ID
    lock_stale_seconds: int = 60
    wal_checkpoint_interval_seconds: int = 30
    git_auto_commit_interval_seconds: int = 600
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
        ]
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
