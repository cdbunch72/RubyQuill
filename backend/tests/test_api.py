"""API smoke tests for Milestone 1 endpoints."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import app


def test_health():
    client = TestClient(app)
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_project_open_checkpoint_flow(settings: Settings, monkeypatch):
    # Ensure API stack sees the temp workspaces root.
    import app.fs.paths as paths_mod
    import app.fs.project as project_mod
    import app.fs.lock as lock_mod
    import app.fs.scenes as scenes_mod
    import app.fs.gitops as gitops_mod
    import app.fs.wal as wal_mod
    import app.api.projects as projects_api
    import app.api.scenes as scenes_api

    def _get() -> Settings:
        return settings

    for mod in (
        paths_mod,
        project_mod,
        lock_mod,
        scenes_mod,
        gitops_mod,
        wal_mod,
        projects_api,
        scenes_api,
    ):
        if hasattr(mod, "get_settings"):
            monkeypatch.setattr(mod, "get_settings", _get)

    # Services construct with get_settings() at init — patch config too.
    monkeypatch.setattr("app.config.get_settings", _get)

    client = TestClient(app)

    created = client.post("/api/projects", json={"title": "API Manuscript"})
    assert created.status_code == 200
    project_id = created.json()["project"]["id"]

    opened = client.post(f"/api/projects/{project_id}/open", json={})
    assert opened.status_code == 200
    body = opened.json()
    assert body["mode"] == "read_write"
    session_id = body["lock"]["session_id"]

    tree = body["tree"]["tree"]
    section = tree["children"][0]
    chapter = section["children"][0]
    scene = chapter["children"][0]
    scene_id = scene["id"]

    hb = client.post(
        f"/api/projects/{project_id}/lock/heartbeat",
        json={"session_id": session_id},
    )
    assert hb.status_code == 200

    steps = client.post(
        f"/api/projects/{project_id}/scenes/{scene_id}/wal/steps",
        json={"steps": [{"stepType": "replace"}], "parent_checkpoint": None},
    )
    assert steps.status_code == 200

    ck = client.post(
        f"/api/projects/{project_id}/scenes/{scene_id}/checkpoint",
        json={
            "body_html": "<p>Hello from the API.</p>",
            "title": "API Scene",
            "git_commit": True,
            "summary": "api test",
        },
    )
    assert ck.status_code == 200
    assert ck.json()["checkpoint_id"]

    loaded = client.get(f"/api/projects/{project_id}/scenes/{scene_id}")
    assert loaded.status_code == 200
    assert loaded.json()["title"] == "API Scene"
    assert "Hello from the API" in loaded.json()["body_html"]
