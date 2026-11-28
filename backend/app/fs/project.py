"""Project creation and project.json management."""

from __future__ import annotations

import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import Settings, get_settings
from app.fs.atomic import atomic_write_text
from app.fs.paths import project_root, user_root
from app.uuid7 import uuid7_str


DEFAULT_PROJECT = {
    "title": "Untitled Manuscript",
    "author": "local_admin",
    "footnote_placement": "end-of-chapter",
    "compile_targets": ["docx", "odt", "html", "epub"],
    "custom_styles": {},
    "lore_bfs": {"max_depth": 2, "max_token_budget": 4000},
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def create_project_layout(
    user_id: str,
    title: str = "Untitled Manuscript",
    project_id: str | None = None,
    settings: Settings | None = None,
) -> Path:
    """Create a full RubyQuill project directory tree and initialize git."""
    settings = settings or get_settings()
    pid = project_id or uuid7_str()
    root = project_root(user_id, pid, settings)
    if root.exists():
        raise FileExistsError(f"Project already exists: {root}")

    dirs = [
        root / "_wal",
        root / "_trash",
        root / "manuscript",
        root / "story_bible" / "characters",
        root / "story_bible" / "locations",
        root / "story_bible" / "lore",
        root / "front_matter" / "default",
        root / "front_matter" / "variations",
        root / "back_matter" / "default",
        root / "back_matter" / "variations",
        root / "assets" / "images",
    ]
    for d in dirs:
        d.mkdir(parents=True, exist_ok=True)

    # Seed hierarchy: Section -> Chapter -> Scene
    section_id = uuid7_str()
    chapter_id = uuid7_str()
    scene_id = uuid7_str()

    section_dir = root / "manuscript" / section_id
    chapter_dir = section_dir / chapter_id
    chapter_dir.mkdir(parents=True, exist_ok=True)

    _write_json(
        root / "manuscript" / "_folder.json",
        {
            "id": "manuscript-root",
            "type": "manuscript",
            "title": title,
            "order": [section_id],
        },
    )
    _write_json(
        section_dir / "_folder.json",
        {
            "id": section_id,
            "type": "section",
            "title": "Part One",
            "order": [chapter_id],
        },
    )
    _write_json(
        chapter_dir / "_folder.json",
        {
            "id": chapter_id,
            "type": "chapter",
            "title": "Chapter 1",
            "number_display": "both",
            "header_image": None,
            "epigraph_quote": None,
            "drop_cap": None,
            "order": [scene_id],
        },
    )
    _write_json(
        root / "_trash" / "_folder.json",
        {"id": "trash-root", "type": "trash", "title": "Trash", "order": []},
    )

    meta_name = f"{scene_id}.json"
    scene_html = (
        f'<!-- rq:scene id="{scene_id}" title="Opening" meta="{meta_name}" -->\n'
        f"<p></p>\n"
    )
    atomic_write_text(chapter_dir / f"{scene_id}.html", scene_html)
    _write_json(
        chapter_dir / meta_name,
        {
            "id": scene_id,
            "title": "Opening",
            "status": "draft",
            "pov": None,
            "setting": None,
            "notes": "",
            "checkpoint_id": None,
            "token_count": 0,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        },
    )

    project_doc = {
        **DEFAULT_PROJECT,
        "id": pid,
        "title": title,
        "author": user_id,
        "created_at": _now_iso(),
        "updated_at": _now_iso(),
    }
    _write_json(root / "project.json", project_doc)

    gitignore = "\n".join([".rq.lock", "*.html.tmp", "*.json.tmp", ".DS_Store", ""])
    atomic_write_text(root / ".gitignore", gitignore)

    _git_init(root)
    return root


def _write_json(path: Path, data: Any) -> None:
    atomic_write_text(path, json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def _git_init(root: Path) -> None:
    subprocess.run(["git", "init"], cwd=root, check=True, capture_output=True)
    subprocess.run(["git", "add", "-A"], cwd=root, check=True, capture_output=True)
    subprocess.run(
        [
            "git",
            "-c",
            "user.name=local_admin",
            "-c",
            "user.email=local@rubyquill.org",
            "commit",
            "--author=local_admin <local@rubyquill.org>",
            "-m",
            "Initial RubyQuill project",
        ],
        cwd=root,
        check=True,
        capture_output=True,
    )


class ProjectService:
    """High-level project listing / creation / metadata."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    def list_projects(self, user_id: str) -> list[dict[str, Any]]:
        base = user_root(user_id, self.settings)
        projects: list[dict[str, Any]] = []
        if not base.is_dir():
            return projects
        for child in sorted(base.iterdir()):
            pj = child / "project.json"
            if child.is_dir() and pj.is_file():
                with open(pj, encoding="utf-8") as fh:
                    data = json.load(fh)
                projects.append(
                    {
                        "id": data.get("id", child.name),
                        "title": data.get("title", child.name),
                        "path": str(child),
                        "updated_at": data.get("updated_at"),
                    }
                )
        return projects

    def create(self, user_id: str, title: str) -> dict[str, Any]:
        root = create_project_layout(user_id, title=title, settings=self.settings)
        with open(root / "project.json", encoding="utf-8") as fh:
            return json.load(fh)

    def get(self, user_id: str, project_id: str) -> dict[str, Any]:
        root = project_root(user_id, project_id, self.settings)
        pj = root / "project.json"
        if not pj.is_file():
            raise FileNotFoundError(f"Project not found: {user_id}/{project_id}")
        with open(pj, encoding="utf-8") as fh:
            return json.load(fh)
