"""Project creation and rq.project_config.json management."""

from __future__ import annotations

import json
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import Settings, get_settings
from app.fs.atomic import atomic_write_text
from app.fs.gitops import init_project_repo
from app.fs.lock import LockService
from app.fs.paths import PROJECT_CONFIG_NAME, project_root, projects_root, title_to_slug
from app.fs.fonts import (
    DEFAULT_EMOJI_EXPORT,
    DEFAULT_EMOJI_FONT_COLOR,
    DEFAULT_EMOJI_FONT_MONO,
    EMOJI_EXPORT_MODES,
)
from app.fs.styles import default_custom_styles, migrate_custom_styles
from app.fs.preferences import normalize_preferences
from app.uuid7 import uuid7_str


DEFAULT_COMPILE_TARGETS = ["html", "docx", "epub"]

DEFAULT_PROJECT = {
    "author": "local_admin",
    "footnote_placement": "end-of-chapter",
    "footnote_marker_style": "ordinal",
    "compile_targets": list(DEFAULT_COMPILE_TARGETS),
    "export_font_colors": False,
    "html_profile": "book",
    "emoji_font_mono": DEFAULT_EMOJI_FONT_MONO,
    "emoji_font_color": DEFAULT_EMOJI_FONT_COLOR,
    "emoji_export": DEFAULT_EMOJI_EXPORT,
    "book_title": "",
    "content_note": "",
    "copyright": "",
    "imprint_name": "",
    "imprint_logo": None,
    "custom_styles": default_custom_styles(),
    "project_fonts": [],
    "typography": normalize_preferences({})["typography"],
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
        root / "_meta",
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
        root / "_exports" / "jobs",
    ]
    for d in dirs:
        d.mkdir(parents=True, exist_ok=True)
    from app.compile.seed import ensure_export_layout

    ensure_export_layout(root)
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
        root / "_meta" / "restore_points.json",
        {"version": 1, "points": []},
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

    gitignore = "\n".join(
        [".rq.lock", "*.html.tmp", "*.json.tmp", ".DS_Store", "_exports/", ""]
    )
    atomic_write_text(root / ".gitignore", gitignore)

    init_project_repo(root)
    return root


def _write_json(path: Path, data: Any) -> None:
    atomic_write_text(path, json.dumps(data, indent=2, ensure_ascii=False) + "\n")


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
        normalized_typography = normalize_preferences(
            {"typography": data.get("typography")}
        )["typography"]
        if data.get("typography") != normalized_typography:
            data["typography"] = normalized_typography
            dirty = True
        marker = data.get("footnote_marker_style")
        if marker not in ("ordinal", "symbol", "id"):
            data["footnote_marker_style"] = "ordinal"
            dirty = True
        if not isinstance(data.get("export_font_colors"), bool):
            data["export_font_colors"] = False
            dirty = True
        if data.get("html_profile") not in ("book", "blog"):
            data["html_profile"] = "book"
            dirty = True
        mono = data.get("emoji_font_mono")
        if not isinstance(mono, str) or not mono.strip():
            data["emoji_font_mono"] = DEFAULT_EMOJI_FONT_MONO
            dirty = True
        color = data.get("emoji_font_color")
        if not isinstance(color, str) or not color.strip():
            data["emoji_font_color"] = DEFAULT_EMOJI_FONT_COLOR
            dirty = True
        if data.get("emoji_export") not in EMOJI_EXPORT_MODES:
            data["emoji_export"] = DEFAULT_EMOJI_EXPORT
            dirty = True
        for key, default in (
            ("book_title", ""),
            ("content_note", ""),
            ("copyright", ""),
            ("imprint_name", ""),
        ):
            if key not in data or data[key] is None:
                data[key] = default
                dirty = True
        if "imprint_logo" not in data:
            data["imprint_logo"] = None
            dirty = True
        targets = data.get("compile_targets")
        if not isinstance(targets, list):
            data["compile_targets"] = list(DEFAULT_COMPILE_TARGETS)
            dirty = True
        else:
            cleaned = [t for t in targets if t != "odt"]
            if not cleaned:
                cleaned = list(DEFAULT_COMPILE_TARGETS)
            if cleaned != targets:
                data["compile_targets"] = cleaned
                dirty = True
        # Ensure fonts dir exists for older projects
        fonts = root / "assets" / "fonts"
        if not fonts.is_dir():
            fonts.mkdir(parents=True, exist_ok=True)
        from app.compile.seed import ensure_export_layout

        if ensure_export_layout(root):
            dirty = True
        # Ensure _exports is gitignored
        gi = root / ".gitignore"
        if gi.is_file():
            text = gi.read_text(encoding="utf-8")
            if "_exports/" not in text:
                gi.write_text(text.rstrip() + "\n_exports/\n", encoding="utf-8")
                dirty = True
        if dirty:
            data["updated_at"] = _now_iso()
            # Never persist ephemeral path
            to_store = {k: v for k, v in data.items() if k != "path"}
            _write_json(pj, to_store)
        data["path"] = str(root)
        return data

    def update(self, slug: str, patch: dict[str, Any]) -> dict[str, Any]:
        data = self.get(slug)
        data.pop("path", None)
        allowed = {
            "custom_styles",
            "project_fonts",
            "footnote_placement",
            "footnote_marker_style",
            "compile_targets",
            "export_font_colors",
            "html_profile",
            "emoji_font_mono",
            "emoji_font_color",
            "emoji_export",
            "book_title",
            "content_note",
            "copyright",
            "imprint_name",
            "imprint_logo",
            "lore_bfs",
            "author",
            "title",
            "typography",
        }
        for key, value in patch.items():
            if key in allowed:
                data[key] = value
        if "custom_styles" in patch:
            data["custom_styles"] = migrate_custom_styles(data["custom_styles"])
        data["updated_at"] = _now_iso()
        root = project_root(slug, self.settings)
        data.pop("path", None)
        _write_json(root / PROJECT_CONFIG_NAME, data)
        data["path"] = str(root)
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
