"""EPUB compile: package shape, include filter, job API, optional EPUBCheck."""

from __future__ import annotations

import os
import shutil
import subprocess
import time
import zipfile
from pathlib import Path

import sys

from fastapi.testclient import TestClient

from app.compile.ir import build_compile_ir
from app.compile.profiles.epub import render_epub
from app.compile.seed import (
    ensure_export_layout,
    project_epub_templates_dir,
    reset_epub_front_matter_templates,
)
from app.config import Settings
from app.fs.atomic import atomic_write_text
from app.fs.project import ProjectService
from app.fs.tree import FolderNode, SceneNode, load_manuscript_tree, write_folder_meta
from app.main import app
from app.uuid7 import uuid7_str

# Minimal 1x1 PNG
_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00"
    b"\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82"
)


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


def _wait_job(client: TestClient, slug: str, job_id: str, timeout: float = 60):
    deadline = time.time() + timeout
    job = None
    while time.time() < deadline:
        st = client.get(f"/api/projects/{slug}/compile/{job_id}")
        assert st.status_code == 200
        job = st.json()["job"]
        if job["status"] in ("done", "error"):
            break
        time.sleep(0.1)
    assert job is not None
    return job


def test_epub_seed_and_reset(project, settings, monkeypatch):
    _patch_settings(settings, monkeypatch)
    slug = project["slug"]
    root = Path(ProjectService(settings).get(slug)["path"])
    ensure_export_layout(root)
    epub_dir = project_epub_templates_dir(root)
    assert (epub_dir / "page.html").is_file()
    assert (epub_dir / "front_matter" / "title.html").is_file()
    custom = epub_dir / "front_matter" / "dedication.html"
    custom.write_text("<!-- customized -->\n", encoding="utf-8")
    reset_epub_front_matter_templates(root)
    assert "rq-dedication" in custom.read_text(encoding="utf-8")


def test_include_ids_filters_scenes(project, settings, monkeypatch):
    _patch_settings(settings, monkeypatch)
    slug = project["slug"]
    tree = load_manuscript_tree(slug)
    section = tree.root.children[0]
    assert isinstance(section, FolderNode)
    chapter = section.children[0]
    assert isinstance(chapter, FolderNode)
    scene = chapter.children[0]
    assert isinstance(scene, SceneNode)

    # Empty include set → no chapters
    ir = build_compile_ir(slug, settings=settings, include_ids=set())
    assert ir.pages == []

    ir2 = build_compile_ir(slug, settings=settings, include_ids={scene.id})
    assert len([p for p in ir2.pages if p.kind == "chapter"]) == 1


def test_epub_package_contents(project, settings, monkeypatch):
    _patch_settings(settings, monkeypatch)
    slug = project["slug"]
    svc = ProjectService(settings)
    cfg = svc.get(slug)
    root = Path(cfg["path"])
    cover = root / "assets" / "images" / "cover.png"
    cover.write_bytes(_PNG)
    svc.update(
        slug,
        {
            "book_title": "EPUB Fixture",
            "author": "Ada",
            "dedication": "For readers",
            "content_note": "Content advisory",
            "copyright": "Ada",
            "imprint_name": "Quill Press",
            "cover_image": "assets/images/cover.png",
        },
    )

    tree = load_manuscript_tree(slug)
    chapter = tree.root.children[0].children[0]  # type: ignore[index]
    assert isinstance(chapter, FolderNode)
    meta = dict(chapter.meta)
    meta["title"] = "Opening"
    write_folder_meta(Path(chapter.path), meta)
    scene = chapter.children[0]
    assert isinstance(scene, SceneNode)
    atomic_write_text(
        Path(scene.path),
        f'<!-- rq:scene id="{scene.id}" title="{scene.title}" meta="{scene.id}.json" -->\n'
        f"<p>Hello EPUB world.</p>\n",
    )

    job_id = uuid7_str()
    (root / "_exports" / job_id).mkdir(parents=True, exist_ok=True)
    epub_path = render_epub(slug, job_id=job_id, settings=settings)
    assert epub_path.is_file()

    with zipfile.ZipFile(epub_path) as zf:
        names = zf.namelist()
        assert names[0] == "mimetype"
        assert zf.getinfo("mimetype").compress_type == zipfile.ZIP_STORED
        assert zf.read("mimetype") == b"application/epub+zip"
        assert "META-INF/container.xml" in names
        assert "EPUB/package.opf" in names
        assert "EPUB/nav.xhtml" in names
        assert "EPUB/xhtml/cover.xhtml" in names
        assert "EPUB/xhtml/title.xhtml" in names
        assert "EPUB/xhtml/copyright.xhtml" in names
        assert "EPUB/xhtml/dedication.xhtml" in names
        assert "EPUB/xhtml/content-note.xhtml" in names
        assert "EPUB/css/book.css" in names
        assert any(n.startswith("EPUB/xhtml/chapter-") for n in names)
        dedic = zf.read("EPUB/xhtml/dedication.xhtml").decode("utf-8")
        assert "For readers" in dedic
        assert "rq-epub-centered" in dedic
        opf = zf.read("EPUB/package.opf").decode("utf-8")
        assert "cover-image" in opf
        assert "properties=\"nav\"" in opf or "properties='nav'" in opf


def test_compile_epub_job_api(project, settings, monkeypatch):
    _patch_settings(settings, monkeypatch)
    client = TestClient(app)
    slug = project["slug"]
    svc = ProjectService(settings)
    root = Path(svc.get(slug)["path"])
    (root / "assets" / "images" / "cover.png").write_bytes(_PNG)
    svc.update(
        slug,
        {
            "dedication": "To CI",
            "copyright": "CI",
            "cover_image": "assets/images/cover.png",
        },
    )

    res = client.post(
        f"/api/projects/{slug}/compile",
        json={
            "targets": ["epub"],
            "profile": "book",
            "overrides": {"book_title": "API Epub"},
        },
    )
    assert res.status_code == 202, res.text
    job_id = res.json()["job_id"]
    job = _wait_job(client, slug, job_id)
    assert job["status"] == "done", job
    assert str(job.get("artifact_name") or "").endswith(".epub")

    dl = client.get(f"/api/projects/{slug}/compile/{job_id}/download")
    assert dl.status_code == 200
    assert dl.content[:2] == b"PK"
    # Persist for optional EPUBCheck in CI
    out = Path(os.environ.get("RQ_EPUB_FIXTURE_OUT", ""))
    if out.parent.is_dir() and out.name:
        out.write_bytes(dl.content)


def test_compile_html_and_epub_wrapper(project, settings, monkeypatch):
    _patch_settings(settings, monkeypatch)
    client = TestClient(app)
    slug = project["slug"]
    res = client.post(
        f"/api/projects/{slug}/compile",
        json={"targets": ["html", "epub"], "profile": "book"},
    )
    assert res.status_code == 202, res.text
    job = _wait_job(client, slug, res.json()["job_id"])
    assert job["status"] == "done", job
    assert str(job.get("artifact_name") or "").endswith("-compile.zip")
    dl = client.get(
        f"/api/projects/{slug}/compile/{job['id']}/download"
    )
    assert dl.status_code == 200
    tmp = Path(settings.projects_dir) / "_bundle_check.zip"
    tmp.write_bytes(dl.content)
    with zipfile.ZipFile(tmp) as zf:
        names = zf.namelist()
        assert any(n.endswith("-html.zip") for n in names)
        assert any(n.endswith(".epub") for n in names)


def test_reset_epub_front_matter_api(project, settings, monkeypatch):
    _patch_settings(settings, monkeypatch)
    client = TestClient(app)
    slug = project["slug"]
    res = client.post(f"/api/projects/{slug}/compile/reset-epub-front-matter")
    assert res.status_code == 200, res.text
    assert res.json()["ok"] is True


def test_epubcheck_fixture_if_available(project, settings, monkeypatch, tmp_path):
    """Run EPUBCheck when RQ_EPUBCHECK_JAR is set (CI)."""
    jar = os.environ.get("RQ_EPUBCHECK_JAR", "").strip()
    if not jar or not Path(jar).is_file():
        return
    if not shutil.which("java"):
        return

    _patch_settings(settings, monkeypatch)
    slug = project["slug"]
    svc = ProjectService(settings)
    root = Path(svc.get(slug)["path"])
    (root / "assets" / "images" / "cover.png").write_bytes(_PNG)
    svc.update(
        slug,
        {
            "book_title": "EPUBCheck Fixture",
            "author": "CI",
            "dedication": "For validation",
            "content_note": "Note",
            "copyright": "CI",
            "imprint_name": "RQ",
            "cover_image": "assets/images/cover.png",
        },
    )
    job_id = uuid7_str()
    (root / "_exports" / job_id).mkdir(parents=True, exist_ok=True)
    epub_path = render_epub(slug, job_id=job_id, settings=settings)
    result = subprocess.run(
        ["java", "-jar", jar, str(epub_path)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stdout + "\n" + result.stderr
