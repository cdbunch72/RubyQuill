"""Path helpers for workspace / project scoping."""

from __future__ import annotations

from pathlib import Path

from app.config import Settings, get_settings


def workspaces_root(settings: Settings | None = None) -> Path:
    root = (settings or get_settings()).workspaces_root
    root.mkdir(parents=True, exist_ok=True)
    return root


def user_root(user_id: str, settings: Settings | None = None) -> Path:
    path = workspaces_root(settings) / user_id
    path.mkdir(parents=True, exist_ok=True)
    return path


def project_root(user_id: str, project_id: str, settings: Settings | None = None) -> Path:
    return user_root(user_id, settings) / project_id


def resolve_project(
    user_id: str,
    project_id: str,
    settings: Settings | None = None,
    *,
    must_exist: bool = True,
) -> Path:
    path = project_root(user_id, project_id, settings)
    if must_exist and not path.is_dir():
        raise FileNotFoundError(f"Project not found: {user_id}/{project_id}")
    return path
