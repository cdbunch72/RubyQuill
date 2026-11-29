"""Load and mutate the manuscript binder tree via `_folder.json` files."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal, Optional

from app.fs.atomic import atomic_write_text
from app.fs.paths import resolve_project
from app.uuid7 import uuid7_str


FolderType = Literal["manuscript", "section", "chapter", "trash"]
NodeKind = Literal["section", "chapter", "scene"]

_DEFAULT_TITLES: dict[NodeKind, str] = {
    "section": "New Section",
    "chapter": "New Chapter",
    "scene": "New Scene",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


@dataclass
class SceneNode:
    id: str
    title: str
    status: str
    path: str
    meta_path: str


@dataclass
class FolderNode:
    id: str
    type: FolderType
    title: str
    path: str
    meta: dict[str, Any] = field(default_factory=dict)
    children: list[FolderNode | SceneNode] = field(default_factory=list)


@dataclass
class ManuscriptTree:
    project_slug: str
    root: FolderNode

    def to_dict(self) -> dict[str, Any]:
        return {
            "project_slug": self.project_slug,
            "tree": _node_to_dict(self.root),
        }


def load_manuscript_tree(project_slug: str) -> ManuscriptTree:
    root_path = resolve_project(project_slug)
    manuscript = root_path / "manuscript"
    root_meta = _read_folder(manuscript / "_folder.json")
    root = FolderNode(
        id=root_meta.get("id", "manuscript-root"),
        type="manuscript",
        title=root_meta.get("title", "Manuscript"),
        path=str(manuscript),
        meta=root_meta,
        children=_load_sections(manuscript, root_meta.get("order", [])),
    )
    return ManuscriptTree(project_slug=project_slug, root=root)


def write_folder_meta(folder_dir: Path, meta: dict[str, Any]) -> None:
    path = folder_dir / "_folder.json"
    atomic_write_text(path, json.dumps(meta, indent=2, ensure_ascii=False) + "\n")


def reorder_children(folder_dir: Path, order: list[str]) -> dict[str, Any]:
    meta = _read_folder(folder_dir / "_folder.json")
    existing = set(meta.get("order", []))
    if set(order) != existing:
        raise ValueError("order must be a permutation of existing children")
    meta["order"] = order
    write_folder_meta(folder_dir, meta)
    return meta


def update_folder_meta(
    folder_dir: Path,
    *,
    title: str | None = None,
    header_image: str | None | object = ...,
) -> dict[str, Any]:
    """Update folder fields. Pass ``header_image`` explicitly (incl. None to clear)."""
    meta = _read_folder(folder_dir / "_folder.json")
    if title is not None:
        cleaned = title.strip()
        if not cleaned:
            raise ValueError("title must not be empty")
        meta["title"] = cleaned
    if header_image is not ...:
        meta["header_image"] = header_image
    write_folder_meta(folder_dir, meta)
    return meta


def update_folder_title(folder_dir: Path, title: str) -> dict[str, Any]:
    meta = _read_folder(folder_dir / "_folder.json")
    cleaned = title.strip()
    if not cleaned:
        raise ValueError("title must not be empty")
    meta["title"] = cleaned
    write_folder_meta(folder_dir, meta)
    return meta


def _insert_after(order: list[str], new_id: str, after_id: str | None) -> list[str]:
    if after_id is None:
        return [*order, new_id]
    if after_id not in order:
        raise ValueError(f"after_id not in parent order: {after_id}")
    idx = order.index(after_id) + 1
    return [*order[:idx], new_id, *order[idx:]]


def create_node(
    project_slug: str,
    *,
    kind: NodeKind,
    parent_relpath: str,
    after_id: str | None = None,
    title: str | None = None,
) -> dict[str, Any]:
    """Create a section, chapter, or scene under ``parent_relpath``.

    Inserts the new id into the parent's ``order`` immediately after ``after_id``,
    or appends when ``after_id`` is None. Returns ``{node, parent_order}``.
    """
    root = resolve_project(project_slug).resolve()
    parent = (root / parent_relpath).resolve()
    if not str(parent).startswith(str(root)):
        raise ValueError("Invalid folder path")
    if not parent.is_dir():
        raise FileNotFoundError(f"Parent folder not found: {parent_relpath}")

    parent_meta_path = parent / "_folder.json"
    parent_meta = _read_folder(parent_meta_path)
    parent_type = parent_meta.get("type")
    expected_parent = {
        "section": "manuscript",
        "chapter": "section",
        "scene": "chapter",
    }[kind]
    if parent_type != expected_parent:
        raise ValueError(
            f"Cannot create {kind} under {parent_type!r}; expected {expected_parent!r}"
        )

    cleaned_title = (title or _DEFAULT_TITLES[kind]).strip()
    if not cleaned_title:
        raise ValueError("title must not be empty")

    new_id = uuid7_str()
    order = list(parent_meta.get("order", []))
    new_order = _insert_after(order, new_id, after_id)

    if kind == "section":
        section_dir = parent / new_id
        section_dir.mkdir(parents=False, exist_ok=False)
        meta = {
            "id": new_id,
            "type": "section",
            "title": cleaned_title,
            "order": [],
        }
        write_folder_meta(section_dir, meta)
        node = {
            "id": new_id,
            "type": "section",
            "title": cleaned_title,
            "path": str(section_dir),
            "meta": meta,
            "children": [],
        }
    elif kind == "chapter":
        chapter_dir = parent / new_id
        chapter_dir.mkdir(parents=False, exist_ok=False)
        meta = {
            "id": new_id,
            "type": "chapter",
            "title": cleaned_title,
            "number_display": "both",
            "header_image": None,
            "epigraph_quote": None,
            "drop_cap": None,
            "order": [],
        }
        write_folder_meta(chapter_dir, meta)
        node = {
            "id": new_id,
            "type": "chapter",
            "title": cleaned_title,
            "path": str(chapter_dir),
            "meta": meta,
            "children": [],
        }
    else:
        meta_name = f"{new_id}.json"
        html_path = parent / f"{new_id}.html"
        meta_path = parent / meta_name
        scene_html = (
            f'<!-- rq:scene id="{new_id}" title="{cleaned_title}" meta="{meta_name}" -->\n'
            f"<p></p>\n"
        )
        atomic_write_text(html_path, scene_html)
        scene_meta = {
            "id": new_id,
            "title": cleaned_title,
            "status": "draft",
            "pov": None,
            "setting": None,
            "notes": "",
            "checkpoint_id": None,
            "token_count": 0,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        }
        atomic_write_text(
            meta_path, json.dumps(scene_meta, indent=2, ensure_ascii=False) + "\n"
        )
        node = {
            "id": new_id,
            "type": "scene",
            "title": cleaned_title,
            "status": "draft",
            "path": str(html_path),
            "meta_path": str(meta_path),
        }

    parent_meta["order"] = new_order
    write_folder_meta(parent, parent_meta)
    return {"node": node, "parent_order": new_order}


def _load_sections(manuscript: Path, order: list[str]) -> list[FolderNode]:
    nodes: list[FolderNode] = []
    for section_id in order:
        section_dir = manuscript / section_id
        if not section_dir.is_dir():
            continue
        meta = _read_folder(section_dir / "_folder.json")
        nodes.append(
            FolderNode(
                id=section_id,
                type="section",
                title=meta.get("title", section_id),
                path=str(section_dir),
                meta=meta,
                children=_load_chapters(section_dir, meta.get("order", [])),
            )
        )
    return nodes


def _load_chapters(section_dir: Path, order: list[str]) -> list[FolderNode]:
    nodes: list[FolderNode] = []
    for chapter_id in order:
        chapter_dir = section_dir / chapter_id
        if not chapter_dir.is_dir():
            continue
        meta = _read_folder(chapter_dir / "_folder.json")
        nodes.append(
            FolderNode(
                id=chapter_id,
                type="chapter",
                title=meta.get("title", chapter_id),
                path=str(chapter_dir),
                meta=meta,
                children=_load_scenes(chapter_dir, meta.get("order", [])),
            )
        )
    return nodes


def _load_scenes(chapter_dir: Path, order: list[str]) -> list[SceneNode]:
    nodes: list[SceneNode] = []
    for scene_id in order:
        html_path = chapter_dir / f"{scene_id}.html"
        meta_path = chapter_dir / f"{scene_id}.json"
        if not html_path.is_file():
            continue
        title = scene_id
        status = "draft"
        if meta_path.is_file():
            with open(meta_path, encoding="utf-8") as fh:
                meta = json.load(fh)
            title = meta.get("title", title)
            status = meta.get("status", status)
        nodes.append(
            SceneNode(
                id=scene_id,
                title=title,
                status=status,
                path=str(html_path),
                meta_path=str(meta_path),
            )
        )
    return nodes


def _read_folder(path: Path) -> dict[str, Any]:
    if not path.is_file():
        raise FileNotFoundError(f"Missing folder metadata: {path}")
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    if "order" not in data:
        data["order"] = []
    return data


def _node_to_dict(node: FolderNode | SceneNode) -> dict[str, Any]:
    if isinstance(node, SceneNode):
        return {
            "id": node.id,
            "type": "scene",
            "title": node.title,
            "status": node.status,
            "path": node.path,
            "meta_path": node.meta_path,
        }
    return {
        "id": node.id,
        "type": node.type,
        "title": node.title,
        "path": node.path,
        "meta": node.meta,
        "children": [_node_to_dict(c) for c in node.children],
    }


def find_scene_paths(project_slug: str, scene_id: str) -> Optional[tuple[Path, Path]]:
    """Locate a scene's .html and .json paths by walking the manuscript tree."""
    tree = load_manuscript_tree(project_slug)

    def walk(node: FolderNode | SceneNode) -> Optional[tuple[Path, Path]]:
        if isinstance(node, SceneNode):
            if node.id == scene_id:
                return Path(node.path), Path(node.meta_path)
            return None
        for child in node.children:
            found = walk(child)
            if found:
                return found
        return None

    return walk(tree.root)
