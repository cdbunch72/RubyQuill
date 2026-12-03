"""HTML compile: placeholders, IR/TOC, zip, job API."""

from __future__ import annotations

import json
import time
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

import sys

from app.compile.ir import TocEntry, build_compile_ir, build_toc_html, chapter_display_title
from app.compile.placeholders import (
    expand_placeholders,
    normalize_var_spans_to_tokens,
    strip_comments,
    strip_scene_header,
)
from app.compile.profiles.book import render_html_book_zip
from app.config import Settings
from app.fs.atomic import atomic_write_text
from app.fs.project import ProjectService
from app.fs.tree import FolderNode, SceneNode, create_node, load_manuscript_tree
from app.main import app
from app.uuid7 import uuid7_str


def _patch_settings(settings: Settings, monkeypatch) -> None:
    def _get() -> Settings:
        return settings

    for mod_name in list(sys.modules):
        if not mod_name.startswith("app."):
            continue
        mod = sys.modules.get(mod_name)
        if mod is not None and hasattr(mod, "get_settings"):
            monkeypatch.setattr(mod, "get_settings", _get)
    monkeypatch.setattr("app.config.get_settings", _get)


def test_placeholder_expand_and_strip():
    html = (
        '<!-- rq:scene id="x" title="T" meta="x.json" -->\n'
        '<p>Hello <span data-rq-var="author">author</span> '
        '<mark data-rq-comment="n">world</mark></p>'
    )
    body = strip_scene_header(html)
    body = strip_comments(body)
    body = normalize_var_spans_to_tokens(body)
    out, missing = expand_placeholders(body, {"author": "Ada"})
    assert "<$author>" not in out
    assert "Ada" in out
    assert "world" in out
    assert "data-rq-comment" not in out
    assert missing == []


def test_chapter_display_and_toc_style():
    titled, _, has_title = chapter_display_title("Dragonfall", 1, "both")
    assert has_title
    assert "Dragonfall" in titled
    generic, _, has2 = chapter_display_title("Chapter 1", 1, "both")
    assert not has2
    assert generic == "Chapter 1"

    toc = build_toc_html(
        [TocEntry(kind="chapter", title="Chapter 1", href="c1.html")],
        ordered=False,
    )
    assert "<ul" in toc
    assert "rq-toc-plain" in toc


def test_ir_front_inline_back_pages(project, settings, monkeypatch):
    _patch_settings(settings, monkeypatch)
    slug = project["slug"]
    svc = ProjectService(settings)
    cfg = svc.get(slug)
    root = Path(cfg["path"])

    # Front matter scene
    fm = create_node(
        slug,
        kind="scene",
        parent_relpath="front_matter/default",
        title="Dedication",
        settings=settings,
    )
    fm_id = fm["node"]["id"]
    fm_html = root / "front_matter" / "default" / f"{fm_id}.html"
    atomic_write_text(
        fm_html,
        f'<!-- rq:scene id="{fm_id}" title="Dedication" meta="{fm_id}.json" -->\n'
        f"<p>For the brave.</p>\n",
    )

    # Back matter scene
    bm = create_node(
        slug,
        kind="scene",
        parent_relpath="back_matter/default",
        title="About the Author",
        settings=settings,
    )
    bm_id = bm["node"]["id"]
    bm_html = root / "back_matter" / "default" / f"{bm_id}.html"
    atomic_write_text(
        bm_html,
        f'<!-- rq:scene id="{bm_id}" title="About the Author" meta="{bm_id}.json" -->\n'
        f"<p>Bio here.</p>\n",
    )

    # Put content in opening scene
    tree = load_manuscript_tree(slug)
    scene = None
    for sec in tree.root.children:
        if isinstance(sec, FolderNode):
            for ch in sec.children:
                if isinstance(ch, FolderNode):
                    for sc in ch.children:
                        if isinstance(sc, SceneNode):
                            scene = sc
                            break
    assert scene is not None
    atomic_write_text(
        Path(scene.path),
        f'<!-- rq:scene id="{scene.id}" title="{scene.title}" meta="{scene.id}.json" -->\n'
        f"<p>Once upon a time.</p>\n",
    )

    ir = build_compile_ir(slug, settings=settings)
    assert "For the brave." in ir.front_matter_html
    assert any(p.kind == "chapter" for p in ir.pages)
    assert any(p.kind == "back" and "About" in p.title for p in ir.pages)
    # Single section → no section TOC entries
    assert all(e.kind != "section" for e in ir.toc_entries)


def test_compile_zip_contents(project, settings, monkeypatch):
    _patch_settings(settings, monkeypatch)
    slug = project["slug"]
    svc = ProjectService(settings)
    svc.update(
        slug,
        {
            "author": "Test Author",
            "content_note": "Contains dragons",
            "copyright": "© 2026",
            "imprint_name": "Gemstone",
        },
    )
    cfg = svc.get(slug)
    root = Path(cfg["path"])
    assert (root / "export" / "templates" / "book" / "index.html").is_file()

    job_id = uuid7_str()
    (root / "_exports" / job_id).mkdir(parents=True, exist_ok=True)
    zip_path = render_html_book_zip(slug, job_id=job_id, settings=settings)
    assert zip_path.is_file()
    with zipfile.ZipFile(zip_path) as zf:
        names = set(zf.namelist())
        assert "index.html" in names
        assert "css/book.css" in names
        assert any(n.startswith("chapter-") and n.endswith(".html") for n in names)
        index = zf.read("index.html").decode("utf-8")
        assert "Test Author" in index
        assert "Contains dragons" in index
        assert "© 2026" in index
        assert "Gemstone" in index


def test_config_migration_drops_odt(project, settings, monkeypatch):
    _patch_settings(settings, monkeypatch)
    slug = project["slug"]
    cfg = ProjectService(settings).get(slug)
    root = Path(cfg["path"])
    pj = root / "rq.project_config.json"
    data = json.loads(pj.read_text(encoding="utf-8"))
    data["compile_targets"] = ["docx", "odt", "html"]
    # Remove new fields to force migrate
    data.pop("html_profile", None)
    data.pop("content_note", None)
    pj.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")

    migrated = ProjectService(settings).get(slug)
    assert "odt" not in migrated["compile_targets"]
    assert migrated["html_profile"] == "book"
    assert "content_note" in migrated
    assert (root / "export" / "templates" / "book" / "index.html").is_file()


def test_compile_job_api(project, settings, monkeypatch):
    _patch_settings(settings, monkeypatch)
    client = TestClient(app)
    slug = project["slug"]

    res = client.post(
        f"/api/projects/{slug}/compile",
        json={"targets": ["html"], "profile": "book"},
    )
    assert res.status_code == 202, res.text
    job_id = res.json()["job_id"]

    # Wait for completion
    deadline = time.time() + 30
    job = None
    while time.time() < deadline:
        st = client.get(f"/api/projects/{slug}/compile/{job_id}")
        assert st.status_code == 200
        job = st.json()["job"]
        if job["status"] in ("done", "error"):
            break
        time.sleep(0.1)
    assert job is not None
    assert job["status"] == "done", job

    dl = client.get(f"/api/projects/{slug}/compile/{job_id}/download")
    assert dl.status_code == 200
    assert dl.headers["content-type"].startswith("application/zip")
    assert dl.content[:2] == b"PK"
