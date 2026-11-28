"""Pytest fixtures — isolate workspaces under a temp directory."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import Settings, get_settings  # noqa: E402
from app.fs.project import create_project_layout  # noqa: E402


@pytest.fixture
def settings(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Settings:
    get_settings.cache_clear()
    s = Settings(workspaces_root=tmp_path / "workspaces")

    def _get() -> Settings:
        return s

    modules = [
        "app.config",
        "app.fs.paths",
        "app.fs.project",
        "app.fs.lock",
        "app.fs.wal",
        "app.fs.scenes",
        "app.fs.gitops",
        "app.main",
    ]
    for mod_name in modules:
        mod = sys.modules.get(mod_name)
        if mod is not None and hasattr(mod, "get_settings"):
            monkeypatch.setattr(mod, "get_settings", _get)

    monkeypatch.setattr("app.config.get_settings", _get)
    return s


@pytest.fixture
def user_id() -> str:
    return "local_admin"


@pytest.fixture
def project(settings: Settings, user_id: str) -> dict:
    root = create_project_layout(
        user_id,
        title="Test Manuscript",
        settings=settings,
    )
    with open(root / "project.json", encoding="utf-8") as fh:
        return json.load(fh)
