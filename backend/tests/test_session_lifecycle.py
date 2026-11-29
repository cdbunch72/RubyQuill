"""Session store, exclusive tab locks, rename/delete, restore-as."""

from __future__ import annotations

from pathlib import Path
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.fs.backup_restore import backup_project, restore_project
from app.fs.lock import LockService
from app.fs.paths import PROJECT_CONFIG_NAME
from app.fs.project import ProjectService, create_project_layout
from app.fs.sessions import COOKIE_NAME, read_session, session_path
from app.main import app


def _patch_settings(settings: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    import sys

    def _get() -> Settings:
        return settings

    for mod_name in (
        "app.config",
        "app.fs.paths",
        "app.fs.project",
        "app.fs.lock",
        "app.fs.backup_restore",
        "app.main",
        "app.api.projects",
    ):
        mod = sys.modules.get(mod_name)
        if mod is not None and hasattr(mod, "get_settings"):
            monkeypatch.setattr(mod, "get_settings", _get)
    monkeypatch.setattr("app.config.get_settings", _get)


def test_session_ensure_creates_store_and_cookie(
    settings: Settings, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
):
    _patch_settings(settings, monkeypatch)
    client = TestClient(app)

    resp = client.post("/api/session")
    assert resp.status_code == 200
    body = resp.json()["session"]
    sid = body["session_id"]
    assert sid
    assert COOKIE_NAME in resp.cookies
    assert resp.cookies[COOKIE_NAME] == sid
    assert session_path(sid).is_file()
    stored = read_session(sid)
    assert stored is not None
    assert stored["session_id"] == sid

    again = client.get("/api/session")
    assert again.status_code == 200
    assert again.json()["session"]["session_id"] == sid


def test_session_patch_tab_and_project(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
):
    _patch_settings(settings, monkeypatch)
    client = TestClient(app)
    created = client.post("/api/session")
    sid = created.json()["session"]["session_id"]

    patched = client.patch(
        "/api/session",
        json={"active_tab_id": "tab-a", "open_project_slug": "My%20Book"},
    )
    assert patched.status_code == 200
    doc = patched.json()["session"]
    assert doc["session_id"] == sid
    assert doc["active_tab_id"] == "tab-a"
    assert doc["open_project_slug"] == "My%20Book"

    cleared = client.patch("/api/session", json={"clear_project": True})
    assert cleared.json()["session"]["open_project_slug"] is None


def test_two_tabs_second_readonly_same_tab_resumes(
    project: dict, user_id: str
):
    locks = LockService()
    slug = project["slug"]
    first = locks.open_project(
        user_id, slug, session_id="sess-1", tab_id="tab-1"
    )
    assert first.mode == "read_write"
    assert first.lock.tab_id == "tab-1"

    second = locks.open_project(
        user_id, slug, session_id="sess-1", tab_id="tab-2"
    )
    assert second.mode == "read_only"
    assert second.caller_tab_id == "tab-2"
    assert second.lock.tab_id == "tab-1"

    resume = locks.open_project(
        user_id, slug, session_id="sess-1", tab_id="tab-1"
    )
    assert resume.mode == "read_write"

    forced = locks.force_acquire(
        user_id, slug, session_id="sess-1", tab_id="tab-2"
    )
    assert forced.lock.tab_id == "tab-2"
    assert locks.release(slug, "sess-1", tab_id="tab-2") is True


def test_api_open_exclusive_by_tab(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
):
    _patch_settings(settings, monkeypatch)
    client = TestClient(app)
    created = client.post("/api/projects", json={"title": "Tab Lock Novel"})
    slug = created.json()["project"]["slug"]

    a = client.post(
        f"/api/projects/{slug}/open",
        json={"session_id": "s1", "tab_id": "t1"},
    )
    assert a.status_code == 200
    assert a.json()["mode"] == "read_write"
    assert a.json()["lock"]["tab_id"] == "t1"

    b = client.post(
        f"/api/projects/{slug}/open",
        json={"session_id": "s1", "tab_id": "t2"},
    )
    assert b.status_code == 200
    assert b.json()["mode"] == "read_only"
    assert b.json()["caller_tab_id"] == "t2"


def test_rename_moves_directory(
    settings: Settings, monkeypatch: pytest.MonkeyPatch, user_id: str
):
    _patch_settings(settings, monkeypatch)
    root = create_project_layout(user_id, title="Old Title", settings=settings)
    old_slug = root.name
    svc = ProjectService(settings=settings)
    data = svc.rename(old_slug, "New Title Book")
    assert data["title"] == "New Title Book"
    assert data["slug"] == quote("New Title Book", safe="")
    assert not root.exists()
    assert (settings.projects_dir / data["slug"] / PROJECT_CONFIG_NAME).is_file()


def test_delete_removes_tree(
    settings: Settings, monkeypatch: pytest.MonkeyPatch, user_id: str
):
    _patch_settings(settings, monkeypatch)
    root = create_project_layout(user_id, title="Doomed", settings=settings)
    slug = root.name
    ProjectService(settings=settings).delete(slug, confirm=True)
    assert not root.exists()


def test_restore_as_new_title(
    settings: Settings, user_id: str
):
    root = create_project_layout(user_id, title="Source Novel", settings=settings)
    slug = root.name
    archive = backup_project(slug, settings=settings)

    result = restore_project(
        archive, new_title="Fresh Copy", settings=settings
    )
    assert result.slug == quote("Fresh Copy", safe="")
    assert result.title == "Fresh Copy"
    assert result.overwritten is False
    assert (settings.projects_dir / slug / PROJECT_CONFIG_NAME).is_file()
    assert (
        settings.projects_dir / result.slug / PROJECT_CONFIG_NAME
    ).is_file()


def test_api_rename_delete(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
):
    _patch_settings(settings, monkeypatch)
    client = TestClient(app)
    created = client.post("/api/projects", json={"title": "Rename Me"})
    slug = created.json()["project"]["slug"]

    opened = client.post(
        f"/api/projects/{slug}/open",
        json={"tab_id": "owner-tab"},
    )
    assert opened.status_code == 200

    renamed = client.patch(
        f"/api/projects/{slug}",
        json={"title": "Renamed Work", "tab_id": "owner-tab"},
    )
    assert renamed.status_code == 200
    new_slug = renamed.json()["project"]["slug"]
    assert new_slug != slug
    assert not (settings.projects_dir / slug).exists()

    deleted = client.delete(
        f"/api/projects/{new_slug}?confirm=true&tab_id=owner-tab"
    )
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True
    assert not (settings.projects_dir / new_slug).exists()
