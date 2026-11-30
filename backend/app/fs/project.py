"""Project creation and rq.project_config.json management."""

from __future__ import annotations

import json
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import Settings, get_settings
from app.fs.atomic import atomic_write_text
from app.fs.lock import LockService
from app.fs.paths import PROJECT_CONFIG_NAME, project_root, projects_root, title_to_slug
from app.fs.styles import default_custom_styles, migrate_custom_styles
from app.uuid7 import uuid7_str


DEFAULT_PROJECT = {
    "author": "local_admin",
    "footnote_placement": "end-of-chapter",
    "footnote_marker_style": "ordinal",
    "compile_targets": ["docx", "odt", "html", "epub"],
    "custom_styles": default_custom_styles(),
    "project_fonts": [],
    "lore_bfs": {"max_depth": 2, "max_token_budget": 4000},
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def create_project_layout(
    user_id: str,
    title: str = "Untitled Manuscript",
    slug: str | None = None,
    settings: Settings | None = None,
) -> Path:
    """Create a full RubyQuill project directory tree and initialize git."""
    settings = settings or get_settings()
    project_slug = slug or title_to_slug(title)
    internal_id = uuid7_str()
    root = project_root(project_slug, settings)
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
        root / "assets" / "fonts",
        root / "_spell",
    ]
    for d in dirs:
        d.mkdir(parents=True, exist_ok=True)
    (root / "_spell" / "project.dic").write_text(
        "# RubyQuill project dictionary\n", encoding="utf-8"
    )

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
    _write_json(
        root / "front_matter" / "default" / "_folder.json",
        {
            "id": "front-matter-default",
            "type": "front_matter",
            "title": "Front Matter",
            "order": [],
        },
    )
    _write_json(
        root / "back_matter" / "default" / "_folder.json",
        {
            "id": "back-matter-default",
            "type": "back_matter",
            "title": "Back Matter",
            "order": [],
        },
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
            "word_count": 0,
            "character_count": 0,
            "token_count": 0,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        },
    )

    project_doc = {
        **DEFAULT_PROJECT,
        "id": internal_id,
        "slug": project_slug,
        "title": title,
        "author": user_id,
        "created_at": _now_iso(),
        "updated_at": _now_iso(),
    }
    _write_json(root / PROJECT_CONFIG_NAME, project_doc)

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

    def list_projects(self, user_id: str | None = None) -> list[dict[str, Any]]:
        del user_id  # reserved for v0.5 multi-user; storage is flat under projects_dir
        base = projects_root(self.settings)
        projects: list[dict[str, Any]] = []
        for child in sorted(base.iterdir()):
            pj = child / PROJECT_CONFIG_NAME
            if child.is_dir() and pj.is_file():
                with open(pj, encoding="utf-8") as fh:
                    data = json.load(fh)
                projects.append(
                    {
                        "id": data.get("id", child.name),
                        "slug": data.get("slug", child.name),
                        "title": data.get("title", child.name),
                        "path": str(child),
                        "updated_at": data.get("updated_at"),
                    }
                )
        return projects

    def create(self, user_id: str, title: str) -> dict[str, Any]:
        root = create_project_layout(user_id, title=title, settings=self.settings)
        with open(root / PROJECT_CONFIG_NAME, encoding="utf-8") as fh:
            return json.load(fh)

    def get(self, slug: str) -> dict[str, Any]:
        root = project_root(slug, self.settings)
        pj = root / PROJECT_CONFIG_NAME
        if not pj.is_file():
            raise FileNotFoundError(f"Project not found: {slug}")
        with open(pj, encoding="utf-8") as fh:
            data = json.load(fh)
        migrated = migrate_custom_styles(data.get("custom_styles"))
        dirty = migrated != data.get("custom_styles")
        data["custom_styles"] = migrated
        if "project_fonts" not in data or not isinstance(data["project_fonts"], list):
            data["project_fonts"] = []
            dirty = True
        marker = data.get("footnote_marker_style")
        if marker not in ("ordinal", "symbol", "id"):
            data["footnote_marker_style"] = "ordinal"
            dirty = True
        # Ensure fonts dir exists for older projects
        fonts = root / "assets" / "fonts"
        if not fonts.is_dir():
            fonts.mkdir(parents=True, exist_ok=True)
        if dirty:
            data["updated_at"] = _now_iso()
            _write_json(pj, data)
        return data

    def update(self, slug: str, patch: dict[str, Any]) -> dict[str, Any]:
        data = self.get(slug)
        allowed = {
            "custom_styles",
            "project_fonts",
            "footnote_placement",
            "footnote_marker_style",
            "compile_targets",
            "lore_bfs",
            "author",
            "title",
        }
        for key, value in patch.items():
            if key in allowed:
                data[key] = value
        if "custom_styles" in patch:
            data["custom_styles"] = migrate_custom_styles(data["custom_styles"])
        data["updated_at"] = _now_iso()
        root = project_root(slug, self.settings)
        _write_json(root / PROJECT_CONFIG_NAME, data)
        return data

    def rename(
        self,
        slug: str,
        new_title: str,
        *,
        tab_id: str | None = None,
    ) -> dict[str, Any]:
        """Rename project title and on-disk slug directory."""
        cleaned = new_title.strip()
        if not cleaned:
            raise ValueError("title must not be empty")
        new_slug = title_to_slug(cleaned)
        root = project_root(slug, self.settings)
        if not (root / PROJECT_CONFIG_NAME).is_file():
            raise FileNotFoundError(f"Project not found: {slug}")

        lock = LockService(self.settings).read(slug)
        if lock is not None and tab_id and lock.tab_id != tab_id:
            raise PermissionError("Cannot rename: another tab holds the lock")

        target = project_root(new_slug, self.settings)
        if new_slug != slug and target.exists():
            raise FileExistsError(f"Project already exists: {new_slug}")

        data = self.get(slug)
        data["title"] = cleaned
        data["slug"] = new_slug
        data["updated_at"] = _now_iso()
        _write_json(root / PROJECT_CONFIG_NAME, data)

        if new_slug != slug:
            root.rename(target)
        return data

    def delete(
        self,
        slug: str,
        *,
        tab_id: str | None = None,
        confirm: bool = False,
    ) -> None:
        if not confirm:
            raise ValueError("confirm=true required to delete project")
        root = project_root(slug, self.settings)
        if not (root / PROJECT_CONFIG_NAME).is_file():
            raise FileNotFoundError(f"Project not found: {slug}")
        lock = LockService(self.settings).read(slug)
        if lock is not None and tab_id and lock.tab_id != tab_id:
            raise PermissionError("Cannot delete: another tab holds the lock")
        # Drop lock file then remove tree
        lock_path = root / ".rq.lock"
        lock_path.unlink(missing_ok=True)
        shutil.rmtree(root)
