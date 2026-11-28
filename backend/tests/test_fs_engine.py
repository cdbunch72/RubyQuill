"""Filesystem engine: project layout, tree, lock, WAL, checkpoint, git."""

from __future__ import annotations

import json
from pathlib import Path

from app.config import Settings
from app.fs.atomic import pretty_print_scene_html
from app.fs.gitops import auto_commit
from app.fs.lock import LockService
from app.fs.scenes import SceneService
from app.fs.tree import load_manuscript_tree
from app.fs.wal import WalService


def test_project_layout_structure(project: dict, settings: Settings, user_id: str):
    root = settings.workspaces_root / user_id / project["id"]
    assert (root / "project.json").is_file()
    assert (root / "manuscript" / "_folder.json").is_file()
    assert (root / "_wal").is_dir()
    assert (root / "_trash" / "_folder.json").is_file()
    assert (root / "story_bible" / "characters").is_dir()
    assert (root / ".git").is_dir()
    assert not (root / ".rq.lock").exists()


def test_manuscript_tree_loader(project: dict, user_id: str):
    tree = load_manuscript_tree(user_id, project["id"])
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
    first = locks.open_project(user_id, project["id"])
    assert first.mode == "read_write"
    second = locks.open_project(user_id, project["id"], session_id="other-session")
    assert second.mode == "read_only"
    assert second.owned_by_caller is False

    forced = locks.force_acquire(user_id, project["id"], session_id="other-session")
    assert forced.lock.session_id == "other-session"
    hb = locks.heartbeat(user_id, project["id"], "other-session")
    assert hb.session_id == "other-session"
    assert locks.release(user_id, project["id"], "other-session") is True


def test_wal_and_checkpoint_recovery(project: dict, user_id: str):
    tree = load_manuscript_tree(user_id, project["id"])
    section = tree.root.children[0]
    chapter = section.children[0]  # type: ignore[index]
    scene = chapter.children[0]  # type: ignore[index]
    scene_id = scene.id  # type: ignore[union-attr]

    scenes = SceneService()
    wal = WalService()

    wal.append_steps(
        user_id,
        project["id"],
        scene_id,
        steps=[{"stepType": "replace", "from": 1, "to": 1, "slice": {}}],
        parent_checkpoint=None,
    )

    result = scenes.checkpoint(
        user_id,
        project["id"],
        scene_id,
        body_html="<p>The sky cracked open.</p><p>Vaelen drew his blade.</p>",
        title="The Ambush",
        git_commit=True,
        summary="first scene draft",
    )
    assert result["checkpoint_id"]
    assert result["git"]["committed"] is True

    # Dirty steps after checkpoint should surface on load.
    wal.append_steps(
        user_id,
        project["id"],
        scene_id,
        steps=[{"stepType": "replace", "from": 2, "to": 2}],
        parent_checkpoint=result["checkpoint_id"],
    )
    doc = scenes.load(user_id, project["id"], scene_id)
    assert doc.title == "The Ambush"
    assert "<p>The sky cracked open.</p>" in doc.body_html
    assert len(doc.recovery_steps) == 1
    assert doc.last_checkpoint_id == result["checkpoint_id"]

    # HTML pretty-print: one block per line + header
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
    # Fresh project already committed at creation.
    result = auto_commit(user_id, project["id"], summary="noop")
    assert result.committed is False
    assert "Nothing to commit" in result.message
