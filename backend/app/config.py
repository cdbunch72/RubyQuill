"""Application configuration (loaded from XDG TOML)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel, Field

from app.app_config import (
    DEFAULT_GIT_AUTO_COMMIT_SECONDS,
    DEFAULT_LOCK_STALE_SECONDS,
    DEFAULT_WAL_CHECKPOINT_SECONDS,
    default_projects_dir,
    load_app_config,
)

DEFAULT_USER_ID = "local_admin"


class Settings(BaseModel):
    """Runtime settings for the local RubyQuill server."""

    projects_dir: Path = Field(default_factory=default_projects_dir)
    default_user_id: str = DEFAULT_USER_ID
    lock_stale_seconds: int = DEFAULT_LOCK_STALE_SECONDS
    wal_checkpoint_interval_seconds: int = DEFAULT_WAL_CHECKPOINT_SECONDS
    git_auto_commit_interval_seconds: int = DEFAULT_GIT_AUTO_COMMIT_SECONDS
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
        ]
    )


def settings_from_app_config(*, create_if_missing: bool = True) -> Settings:
    cfg = load_app_config(create_if_missing=create_if_missing)
    return Settings(
        projects_dir=Path(str(cfg["projects_dir"])).expanduser(),
        lock_stale_seconds=int(cfg.get("lock_stale_seconds", DEFAULT_LOCK_STALE_SECONDS)),
        wal_checkpoint_interval_seconds=int(
            cfg.get(
                "wal_checkpoint_interval_seconds",
                DEFAULT_WAL_CHECKPOINT_SECONDS,
            )
        ),
        git_auto_commit_interval_seconds=int(
            cfg.get(
                "git_auto_commit_interval_seconds",
                DEFAULT_GIT_AUTO_COMMIT_SECONDS,
            )
        ),
    )


@lru_cache
def get_settings() -> Settings:
    return settings_from_app_config(create_if_missing=True)


def reload_settings() -> Settings:
    """Clear cache and reload from TOML (e.g. after PUT /api/config)."""
    clear = getattr(get_settings, "cache_clear", None)
    if callable(clear):
        clear()
    return get_settings()
