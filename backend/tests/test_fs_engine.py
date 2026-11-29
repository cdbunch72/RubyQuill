"""Filesystem engine: project layout, tree, lock, WAL, checkpoint, git, slugs."""

from __future__ import annotations

from pathlib import Path

from app.app_config import DEFAULT_LOCK_STALE_SECONDS, load_app_config
from app.config import Settings
from app.fs.atomic import pretty_print_scene_html
from app.fs.gitops import auto_commit
from app.fs.lock import LockService
from app.fs.paths import PROJECT_CONFIG_NAME, title_to_slug
from app.fs.project import create_project_layout
from app.fs.scenes import SceneService
from app.fs.tree import load_manuscript_tree
from app.fs.wal import WalService


def test_lock_stale_default_is_30_minutes(settings: Settings):
    assert DEFAULT_LOCK_STALE_SECONDS == 1800
    assert settings.lock_stale_seconds == 1800
    cfg = load_app_config(create_if_missing=False)
    assert cfg["lock_stale_seconds"] == 1800


def test_slug_url_encoding_distinguishes_space_and_underscore(settings: Settings, user_id: str):
    a = title_to_slug("My Novel")
    b = title_to_slug("My_Novel")
    assert a == "My%20Novel"
    assert b == "My_Novel"
    assert a != b

    create_project_layout(user_id, title="My Novel", settings=settings)
    create_project_layout(user_id, title="My_Novel", settings=settings)
    assert (settings.projects_dir / a).is_dir()
    assert (settings.projects_dir / b).is_dir()


def test_project_layout_structure(project: dict, settings: Settings):
    slug = project["slug"]
    root = settings.projects_dir / slug
    assert (root / PROJECT_CONFIG_NAME).is_file()
    assert (root / "manuscript" / "_folder.json").is_file()
    assert (root / "_wal").is_dir()
    assert (root / "_trash" / "_folder.json").is_file()
    assert (root / "story_bible" / "characters").is_dir()
    assert (root / ".git").is_dir()
    assert not (root / ".rq.lock").exists()
    assert project["slug"] == title_to_slug("Test Manuscript")


def test_manuscript_tree_loader(project: dict):
    tree = load_manuscript_tree(project["slug"])
    assert tree.project_slug == project["slug"]
    assert tree.root.type == "manuscript"
    assert len(tree.root.children) == 1
    section = tree.root.children[0]
    assert section.type == "section"  # type: ignore[union-attr]
    chapter = section.children[0]  # type: ignore[union-attr]
    assert chapter.type == "chapter"  # type: ignore[union-attr]
    scene = chapter.children[0]  # type: ignore[union-attr]
    assert scene.id  # type: ignore[union-attr]
    assert scene.title == "Opening"  # type: ignore[union-attr]


def test_session_lock_readonly_second_session(project: dict, user_id: str):
    locks = LockService()
    slug = project["slug"]
    first = locks.open_project(user_id, slug)
    assert first.mode == "read_write"
    assert first.caller_session_id == first.lock.session_id
    second = locks.open_project(user_id, slug, session_id="other-session")
    assert second.mode == "read_only"
    assert second.owned_by_caller is False
    # Caller keeps a distinct session id; lock payload still describes the holder.
    assert second.caller_session_id == "other-session"
    assert second.lock.session_id == first.lock.session_id

    forced = locks.force_acquire(user_id, slug, session_id="other-session")
    assert forced.lock.session_id == "other-session"
    hb = locks.heartbeat(slug, "other-session")
    assert hb.session_id == "other-session"
    assert locks.release(slug, "other-session") is True


def test_stale_lock_is_reclaimed(project: dict, user_id: str, settings: Settings):
    from datetime import datetime, timedelta, timezone
    from pathlib import Path
    import json

    locks = LockService(settings=settings)
    slug = project["slug"]
    first = locks.open_project(user_id, slug)
    assert first.mode == "read_write"

    # Backdate heartbeat beyond stale window without refreshing via hello.
    path = locks.lock_path(slug)
    stale_at = (
        datetime.now(timezone.utc) - timedelta(seconds=settings.lock_stale_seconds + 5)
    ).replace(microsecond=0).isoformat()
    data = json.loads(path.read_text(encoding="utf-8"))
    data["heartbeat_at"] = stale_at
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")

    second = locks.open_project(user_id, slug, session_id="fresh-session")
    assert second.mode == "read_write"
    assert second.lock.session_id == "fresh-session"


def test_wal_and_checkpoint_recovery(project: dict, user_id: str):
    slug = project["slug"]
    tree = load_manuscript_tree(slug)
    section = tree.root.children[0]
    chapter = section.children[0]  # type: ignore[index]
    scene = chapter.children[0]  # type: ignore[index]
    scene_id = scene.id  # type: ignore[union-attr]

    scenes = SceneService()
    wal = WalService()

    wal.append_steps(
        user_id,
        slug,
        scene_id,
        steps=[{"stepType": "replace", "from": 1, "to": 1, "slice": {}}],
        parent_checkpoint=None,
    )

    result = scenes.checkpoint(
        user_id,
        slug,
        scene_id,
        body_html="<p>The sky cracked open.</p><p>Vaelen drew his blade.</p>",
        title="The Ambush",
        git_commit=True,
        summary="first scene draft",
    )
    assert result["checkpoint_id"]
    assert result["git"]["committed"] is True

    wal.append_steps(
        user_id,
        slug,
        scene_id,
        steps=[{"stepType": "replace", "from": 2, "to": 2}],
        parent_checkpoint=result["checkpoint_id"],
    )
    doc = scenes.load(user_id, slug, scene_id)
    assert doc.title == "The Ambush"
    assert "<p>The sky cracked open.</p>" in doc.body_html
    assert len(doc.recovery_steps) == 1
    assert doc.last_checkpoint_id == result["checkpoint_id"]

    html_path = Path(doc.html_path)
    text = html_path.read_text(encoding="utf-8")
    assert text.startswith("<!-- rq:scene")
    lines = [ln for ln in text.splitlines() if ln.startswith("<p>")]
    assert len(lines) == 2


def test_pretty_print_scene_html():
    out = pretty_print_scene_html(
        "0195f8a3-0000-7000-8000-000000000099",
        'The "Ambush"',
        "0195f8a3-0000-7000-8000-000000000099.json",
        "<p>One</p><blockquote>Two</blockquote><hr data-rq-break=\"major\" /><p>Three</p>",
    )
    assert 'title="The &quot;Ambush&quot;"' in out
    assert out.count("\n") >= 4


def test_git_auto_commit_noop_when_clean(project: dict, user_id: str):
    result = auto_commit(user_id, project["slug"], summary="noop")
    assert result.committed is False
    assert "Nothing to commit" in result.message
