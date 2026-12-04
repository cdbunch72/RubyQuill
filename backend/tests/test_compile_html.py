"""HTML compile: placeholders, IR/TOC, zip, job API."""

from __future__ import annotations

import json
import time
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

import sys

from app.compile.footnotes import rewrite_footnote_markers
from app.compile.ir import (
    TocEntry,
    build_compile_ir,
    build_toc_html,
    chapter_display_title,
    chapter_slug_source,
    join_scene_bodies,
)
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
from app.fs.tree import FolderNode, SceneNode, create_node, load_manuscript_tree, write_folder_meta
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

    assert chapter_slug_source("Seattle", 4) == "Seattle"
    assert chapter_slug_source("Chapter 1", 1) == ""
    assert chapter_slug_source("Chapter 2: The Lore", 2) == "The Lore"

    toc = build_toc_html(
        [TocEntry(kind="chapter", title="Chapter 1", href="c1.html")],
        ordered=False,
    )
    assert "<ul" in toc
    assert "rq-toc-plain" in toc


def test_toc_nested_ol_name_only_and_back_siblings():
    toc = build_toc_html(
        [
            TocEntry(kind="section", title="Surviving"),
            TocEntry(kind="chapter", title="The Dance", href="chapter-01-the-dance.html"),
            TocEntry(kind="chapter", title="Victor's New Life Blows Up", href="chapter-02-boom.html"),
            TocEntry(kind="chapter", title="After Graduation", href="chapter-03-grad.html"),
            TocEntry(kind="section", title="Building a Life"),
            TocEntry(kind="chapter", title="Seattle", href="chapter-04-seattle.html"),
            TocEntry(kind="chapter", title="The Lore", href="chapter-05-lore.html"),
            TocEntry(kind="back", title="Author's Note", href="back-authors-note.html"),
        ],
        ordered=True,
    )
    assert 'class="rq-toc-root"' in toc
    assert 'class="rq-toc-section-name"' in toc
    assert "Surviving" in toc
    assert '<ol start="4">' in toc
    assert "Author" in toc
    # Back matter is a top-level li, not under a Back Matter heading/list
    assert "Back Matter" not in toc
    assert toc.strip().startswith("<ul")
    assert toc.count("<ol") == 2


def test_toc_explicit_chapter_labels_use_ul():
    toc = build_toc_html(
        [
            TocEntry(kind="section", title="Part One"),
            TocEntry(
                kind="chapter",
                title="Chapter 1: Seattle",
                href="chapter-01-seattle.html",
            ),
            TocEntry(kind="back", title="Notes", href="back-notes.html"),
        ],
        ordered=False,
    )
    assert "<ol" not in toc
    assert 'class="rq-toc-plain"' in toc
    assert "Notes" in toc


def test_join_scene_bodies_inserts_minor_break():
    assert join_scene_bodies([]) == ""
    assert join_scene_bodies(["<p>A</p>"]) == "<p>A</p>"
    joined = join_scene_bodies(["<p>A</p>", "<p>B</p>", "<p>C</p>"])
    assert joined.count('data-rq-break="minor"') == 2
    assert joined.startswith("<p>A</p>")
    assert joined.endswith("<p>C</p>")
    assert "<p>A</p>\n<hr data-rq-break=\"minor\" />\n<p>B</p>" in joined


def test_rewrite_footnote_markers_ordinal():
    html = (
        '<p>See this<sup data-rq-fn-ref="tms" class="rq-footnote">'
        '<a href="#fn-tms" role="doc-noteref">[tms]</a></sup>.</p>'
        '<div class="rq-footnotes" data-rq-footnotes="true">'
        '<aside data-rq-fn-id="tms" id="fn-tms" role="doc-footnote" '
        'class="rq-footnote-aside"><p>Real treatment.</p></aside>'
        "</div>"
    )
    out = rewrite_footnote_markers(html, "ordinal")
    assert ">[1]</a>" in out or ">[1]<" in out
    assert "[tms]" not in out
    assert 'class="rq-fn-marker"' in out
    assert "> [1]<" in out.replace("</a>", "") or "[1]" in out
    assert 'id="fnref-tms"' in out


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
            "book_title": "Exported Title",
            "author": "Test Author",
            "content_note": "Contains dragons",
            "copyright": "Test Author",
            "imprint_name": "Gemstone",
        },
    )
    cfg = svc.get(slug)
    root = Path(cfg["path"])
    assert (root / "export" / "templates" / "book" / "index.html").is_file()

    # Rename default chapter to a real title so filename is chapter-01-<slug>.html
    tree = load_manuscript_tree(slug)
    chapter = tree.root.children[0].children[0]  # type: ignore[index]
    assert isinstance(chapter, FolderNode)
    meta = dict(chapter.meta)
    meta["title"] = "Seattle"
    write_folder_meta(Path(chapter.path), meta)

    scene = chapter.children[0]
    assert isinstance(scene, SceneNode)
    atomic_write_text(
        Path(scene.path),
        f'<!-- rq:scene id="{scene.id}" title="{scene.title}" meta="{scene.id}.json" -->\n'
        f'<p>Hello<sup data-rq-fn-ref="tms" class="rq-footnote">'
        f'<a href="#fn-tms" role="doc-noteref">[tms]</a></sup></p>\n'
        f'<div class="rq-footnotes" data-rq-footnotes="true">'
        f'<aside data-rq-fn-id="tms" id="fn-tms" role="doc-footnote">'
        f"<p>Note body.</p></aside></div>\n",
    )

    job_id = uuid7_str()
    (root / "_exports" / job_id).mkdir(parents=True, exist_ok=True)
    zip_path = render_html_book_zip(slug, job_id=job_id, settings=settings)
    assert zip_path.is_file()
    with zipfile.ZipFile(zip_path) as zf:
        names = set(zf.namelist())
        assert "index.html" in names
        assert "css/book.css" in names
        assert "chapter-01-seattle.html" in names
        assert "chapter-01-chapter-1-seattle.html" not in names
        index = zf.read("index.html").decode("utf-8")
        assert "Exported Title" in index
        assert "Test Author" in index
        assert "Contains dragons" in index
        assert "© " in index and "Test Author" in index
        assert "Gemstone" in index
        assert 'class="rq-toc-root"' in index or "rq-toc" in index
        chapter_html = zf.read("chapter-01-seattle.html").decode("utf-8")
        assert "[1]" in chapter_html
        assert "[tms]" not in chapter_html
        assert "rq-fn-marker" in chapter_html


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
