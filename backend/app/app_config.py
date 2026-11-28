"""XDG app-wide TOML configuration (read via tomllib, write via tomli-w)."""

from __future__ import annotations

import os
import tomllib
from pathlib import Path
from typing import Any

import tomli_w

APP_NAME = "RubyQuill"
DEFAULT_LOCK_STALE_SECONDS = 1800
DEFAULT_WAL_CHECKPOINT_SECONDS = 30
DEFAULT_GIT_AUTO_COMMIT_SECONDS = 600


def xdg_config_home() -> Path:
    raw = os.environ.get("XDG_CONFIG_HOME")
    if raw:
        return Path(raw).expanduser()
    return Path.home() / ".config"


def xdg_data_home() -> Path:
    raw = os.environ.get("XDG_DATA_HOME")
    if raw:
        return Path(raw).expanduser()
    return Path.home() / ".local" / "share"


def default_projects_dir() -> Path:
    return xdg_data_home() / APP_NAME


def app_config_path() -> Path:
    return xdg_config_home() / APP_NAME / "config.toml"


def default_app_config() -> dict[str, Any]:
    return {
        "projects_dir": str(default_projects_dir()),
        "lock_stale_seconds": DEFAULT_LOCK_STALE_SECONDS,
        "wal_checkpoint_interval_seconds": DEFAULT_WAL_CHECKPOINT_SECONDS,
        "git_auto_commit_interval_seconds": DEFAULT_GIT_AUTO_COMMIT_SECONDS,
    }


def load_app_config(*, create_if_missing: bool = True) -> dict[str, Any]:
    """Load app TOML; optionally write defaults on first run."""
    path = app_config_path()
    if not path.is_file():
        cfg = default_app_config()
        if create_if_missing:
            save_app_config(cfg)
        return cfg

    with open(path, "rb") as fh:
        data = tomllib.load(fh)

    merged = default_app_config()
    merged.update({k: v for k, v in data.items() if v is not None})
    if "projects_dir" in merged:
        merged["projects_dir"] = str(Path(str(merged["projects_dir"])).expanduser())
    return merged


def save_app_config(config: dict[str, Any]) -> Path:
    """Atomically-ish write app config TOML (write temp then replace)."""
    path = app_config_path()
    path.parent.mkdir(parents=True, exist_ok=True)

    payload = default_app_config()
    payload.update(config)
    payload["projects_dir"] = str(Path(str(payload["projects_dir"])).expanduser())

    tmp = path.with_suffix(".toml.tmp")
    with open(tmp, "wb") as fh:
        tomli_w.dump(payload, fh)
    tmp.replace(path)
    return path


def update_app_config(updates: dict[str, Any]) -> dict[str, Any]:
    cfg = load_app_config(create_if_missing=True)
    cfg.update({k: v for k, v in updates.items() if v is not None})
    save_app_config(cfg)
    return load_app_config(create_if_missing=False)
