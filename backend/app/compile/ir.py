"""Build profile-agnostic compile IR from binder + matter."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal
from urllib.parse import unquote

from app.compile.footnotes import normalize_marker_style, rewrite_footnote_markers
from app.compile.placeholders import (
    build_glossary_html,
    escape_plain,
    imprint_logo_html,
    normalize_var_spans_to_tokens,
    strip_comments,
    strip_scene_header,
)
from app.config import Settings, get_settings
from app.fs.lore import list_cards
from app.fs.paths import resolve_project
from app.fs.project import ProjectService
from app.fs.tree import (
    FolderNode,
    SceneNode,
    load_manuscript_tree,
    load_matter_folder,
)

PageKind = Literal["chapter", "back"]

_IMG_SRC_RE = re.compile(
    r'(<img\b[^>]*\bsrc=")([^"]+)(")',
    re.I,
)
_API_IMAGE_RE = re.compile(
    r"^/api/projects/[^/]+/assets/images/(.+)$",
    re.I,
)
_GENERIC_CHAPTER_RE = re.compile(
    r"^chapter\s+\d+\s*$",
    re.I,
)
_CHAPTER_NUM_PREFIX_RE = re.compile(
    r"^chapter\s+\d+\s*:\s*",
    re.I,
)


@dataclass
class TocEntry:
    kind: Literal["section", "chapter", "back"]
    title: str
    href: str | None = None
    section_id: str | None = None


@dataclass
class CompilePage:
    kind: PageKind
    id: str
    title: str
    slug: str
    filename: str
    heading_html: str
    body_html: str
    section_id: str | None = None
    section_title: str | None = None
    number_label: str | None = None
    header_image_zip: str | None = None


@dataclass
class BookMeta:
    title: str  # book title (export); falls back to project title
    project_title: str
    author: str
    content_note: str
    copyright: str  # holder only
    imprint_name: str
    imprint_logo_src: str | None
    project_slug: str
    year: str


@dataclass
class CompileIR:
    meta: BookMeta
    pages: list[CompilePage] = field(default_factory=list)
    front_matter_html: str = ""
    toc_entries: list[TocEntry] = field(default_factory=list)
    # True → nested <ol> (name-only chapter labels). False → nested unmarked <ul>.
    toc_ordered: bool = False
    image_map: dict[str, str] = field(default_factory=dict)  # project rel -> zip rel
    warnings: list[str] = field(default_factory=list)
    glossary_values: dict[str, str] = field(default_factory=dict)


def slugify(text: str, fallback: str = "page") -> str:
    cleaned = unquote(text or "").strip().lower()
    cleaned = re.sub(r"[^\w\s-]", "", cleaned, flags=re.UNICODE)
    cleaned = re.sub(r"[\s_]+", "-", cleaned).strip("-")
    return cleaned or fallback


def chapter_display_title(
    title: str,
    index: int,
    number_display: str | None,
) -> tuple[str, str | None, bool]:
    """Return (display_title, number_label, has_real_title).

    has_real_title False when the chapter is effectively "Chapter N" only.
    """
    raw = (title or "").strip() or f"Chapter {index}"
    nd = (number_display or "both").lower()
    generic = bool(_GENERIC_CHAPTER_RE.match(raw))
    num_label = f"Chapter {index}"

    if nd == "number":
        return num_label, num_label, False
    if nd == "title":
        return raw, None, not generic
    # both
    if generic:
        # Title already looks like Chapter N — don't prefix again
        return raw, num_label, False
    return f"{num_label}: {raw}", num_label, True


def _read_scene_body(html_path: Path) -> str:
    raw = html_path.read_text(encoding="utf-8")
    body = strip_scene_header(raw)
    body = strip_comments(body)
    body = normalize_var_spans_to_tokens(body)
    return body.strip()


def _rewrite_images(
    html_text: str,
    *,
    image_map: dict[str, str],
    used_names: set[str],
) -> str:
    def _repl(match: re.Match[str]) -> str:
        prefix, src, suffix = match.group(1), match.group(2), match.group(3)
        name: str | None = None
        api = _API_IMAGE_RE.match(src)
        if api:
            name = unquote(api.group(1))
        elif src.startswith("assets/images/"):
            name = src.split("/", 2)[-1]
        elif "/assets/images/" in src:
            name = src.rsplit("/", 1)[-1]
        if not name:
            return match.group(0)
        used_names.add(name)
        zip_rel = f"images/{name}"
        image_map[f"assets/images/{name}"] = zip_rel
        return f"{prefix}{zip_rel}{suffix}"

    return _IMG_SRC_RE.sub(_repl, html_text)


def chapter_slug_source(title: str, index: int) -> str:
    """Title text used for filename slug (no Chapter N: display prefix)."""
    raw = (title or "").strip()
    if not raw or _GENERIC_CHAPTER_RE.match(raw):
        return ""
    stripped = _CHAPTER_NUM_PREFIX_RE.sub("", raw).strip()
    return stripped or raw


# Inserted between binder scenes within a chapter (editor default kind).
_SCENE_BOUNDARY_BREAK = '<hr data-rq-break="minor" />'


def join_scene_bodies(bodies: list[str]) -> str:
    """Concatenate non-empty scene HTML with a minor scene break between each."""
    if not bodies:
        return ""
    if len(bodies) == 1:
        return bodies[0]
    return f"\n{_SCENE_BOUNDARY_BREAK}\n".join(bodies)


def build_toc_html(entries: list[TocEntry], *, ordered: bool) -> str:
    """Build TOC as one unmarked outer ``<ul>``.

    - Multi-section: each section is an ``<li>`` with a ``span.rq-toc-section-name``
      plus a nested chapter list.
    - Single section: one chapters ``<li>`` with no section label.
    - Nested list is ``<ol start>`` only when ``ordered`` (name-only labels);
      otherwise unmarked ``<ul>``.
    - Back-matter items are top-level ``<li>`` siblings (not a nested list).
    """
    if not entries:
        return '<p class="rq-toc-empty">No chapters yet.</p>'

    # Group: sequence of (section_title|None, chapters[]) then backs
    groups: list[tuple[str | None, list[TocEntry]]] = []
    current_section: str | None = None
    current_chapters: list[TocEntry] = []
    backs: list[TocEntry] = []
    saw_section = False

    def flush_chapters() -> None:
        nonlocal current_chapters
        if current_chapters:
            groups.append((current_section, current_chapters))
            current_chapters = []

    for entry in entries:
        if entry.kind == "section":
            flush_chapters()
            current_section = entry.title
            saw_section = True
            continue
        if entry.kind == "back":
            flush_chapters()
            backs.append(entry)
            continue
        current_chapters.append(entry)
    flush_chapters()

    # If we never emitted section markers (single-section book), one unlabeled group
    if not saw_section and not groups and any(e.kind == "chapter" for e in entries):
        # Shouldn't happen if chapters were collected; safety no-op
        pass

    parts: list[str] = ['<ul class="rq-toc-root">']
    chapter_count = 0

    def nested_open(start_at: int) -> str:
        if ordered:
            if start_at > 1:
                return f'<ol start="{start_at}">'
            return "<ol>"
        return '<ul class="rq-toc-plain">'

    def nested_close() -> str:
        return "</ol>" if ordered else "</ul>"

    for section_title, chapters in groups:
        if not chapters:
            continue
        start_at = chapter_count + 1
        inner = [nested_open(start_at)]
        for ch in chapters:
            chapter_count += 1
            href = ch.href or "#"
            inner.append(
                f'<li><a href="{escape_plain(href)}">{escape_plain(ch.title)}</a></li>'
            )
        inner.append(nested_close())
        nested = "\n".join(inner)
        if section_title:
            parts.append(
                "<li>"
                f'<span class="rq-toc-section-name">{escape_plain(section_title)}</span>'
                f"<br />\n{nested}\n</li>"
            )
        else:
            parts.append(f'<li class="rq-toc-chapters">\n{nested}\n</li>')

    for entry in backs:
        href = entry.href or "#"
        parts.append(
            f'<li><a href="{escape_plain(href)}">{escape_plain(entry.title)}</a></li>'
        )

    parts.append("</ul>")
    return "\n".join(parts)


def build_compile_ir(
    project_slug: str,
    *,
    settings: Settings | None = None,
) -> CompileIR:
    settings = settings or get_settings()
    root = resolve_project(project_slug, settings)
    config = ProjectService(settings).get(project_slug)
    tree = load_manuscript_tree(project_slug)
    front = load_matter_folder(project_slug, "front_matter")
    back = load_matter_folder(project_slug, "back_matter")

    imprint_logo_cfg = config.get("imprint_logo")
    imprint_zip: str | None = None
    image_map: dict[str, str] = {}
    used_images: set[str] = set()

    if isinstance(imprint_logo_cfg, str) and imprint_logo_cfg.strip():
        rel = imprint_logo_cfg.strip().lstrip("/")
        if rel.startswith("assets/images/"):
            name = Path(rel).name
            imprint_zip = f"images/{name}"
            image_map[rel] = imprint_zip
            used_images.add(name)

    project_title = str(config.get("title") or "Untitled")
    book_title = str(config.get("book_title") or "").strip() or project_title
    year = str(datetime.now(timezone.utc).year)
    meta = BookMeta(
        title=book_title,
        project_title=project_title,
        author=str(config.get("author") or ""),
        content_note=str(config.get("content_note") or ""),
        copyright=str(config.get("copyright") or ""),
        imprint_name=str(config.get("imprint_name") or ""),
        imprint_logo_src=imprint_zip,
        project_slug=project_slug,
        year=year,
    )

    ir = CompileIR(meta=meta, image_map=image_map)
    marker_style = normalize_marker_style(config.get("footnote_marker_style"))

    # Front matter fragment
    front_parts: list[str] = []
    for child in front.children:
        if isinstance(child, SceneNode):
            body = _read_scene_body(Path(child.path))
            body = _rewrite_images(body, image_map=image_map, used_names=used_images)
            body = rewrite_footnote_markers(body, marker_style)
            if body:
                front_parts.append(body)
    ir.front_matter_html = "\n".join(front_parts)

    sections = [
        c for c in tree.root.children if isinstance(c, FolderNode) and c.type == "section"
    ]
    multi_section = len(sections) > 1
    chapter_index = 0
    name_only_chapters = 0
    explicit_label_chapters = 0
    used_slugs: set[str] = set()

    def unique_filename(prefix: str, title: str, fallback_id: str) -> tuple[str, str]:
        """``prefix-slug.html``, or ``prefix.html`` when title slug is empty."""
        base = slugify(title, fallback="") if (title or "").strip() else ""
        if not base:
            slug = prefix
            n = 2
            while slug in used_slugs:
                slug = f"{prefix}-{n}"
                n += 1
            used_slugs.add(slug)
            return slug, f"{slug}.html"
        slug = base
        n = 2
        while f"{prefix}-{slug}" in used_slugs or slug in used_slugs:
            slug = f"{base}-{n}"
            n += 1
        full = f"{prefix}-{slug}"
        used_slugs.add(full)
        return full, f"{full}.html"

    for section in sections:
        chapters = [
            c
            for c in section.children
            if isinstance(c, FolderNode) and c.type == "chapter"
        ]
        if multi_section and chapters:
            ir.toc_entries.append(
                TocEntry(kind="section", title=section.title, href=None, section_id=section.id)
            )

        for chapter in chapters:
            chapter_index += 1
            nd_raw = chapter.meta.get("number_display")
            nd = nd_raw if isinstance(nd_raw, str) else None
            nd_norm = (nd or "both").lower()
            display, num_label, _has_title = chapter_display_title(
                chapter.title, chapter_index, nd
            )
            # Name-only TOC labels → <ol>; Chapter N / Chapter N: title → <ul>
            if nd_norm == "title":
                name_only_chapters += 1
                toc_label = (chapter.title or "").strip() or display
            else:
                explicit_label_chapters += 1
                toc_label = display

            scene_bodies: list[str] = []
            for scene in chapter.children:
                if not isinstance(scene, SceneNode):
                    continue
                body = _read_scene_body(Path(scene.path))
                body = _rewrite_images(
                    body, image_map=image_map, used_names=used_images
                )
                if body:
                    scene_bodies.append(body)

            body_html = rewrite_footnote_markers(
                join_scene_bodies(scene_bodies), marker_style
            )
            slug_src = chapter_slug_source(chapter.title, chapter_index)
            slug, filename = unique_filename(
                f"chapter-{chapter_index:02d}", slug_src, chapter.id
            )

            header_zip: str | None = None
            header_image = chapter.meta.get("header_image")
            if isinstance(header_image, str) and header_image.strip():
                rel = header_image.strip()
                name = Path(rel).name
                header_zip = f"images/{name}"
                image_map[rel if rel.startswith("assets/") else f"assets/images/{name}"] = (
                    header_zip
                )
                used_images.add(name)

            page = CompilePage(
                kind="chapter",
                id=chapter.id,
                title=display,
                slug=slug,
                filename=filename,
                heading_html=escape_plain(display),
                body_html=body_html,
                section_id=section.id,
                section_title=section.title,
                number_label=num_label,
                header_image_zip=header_zip,
            )
            ir.pages.append(page)
            ir.toc_entries.append(
                TocEntry(
                    kind="chapter",
                    title=toc_label,
                    href=filename,
                    section_id=section.id,
                )
            )

    # Back matter: one page per scene
    for child in back.children:
        if not isinstance(child, SceneNode):
            continue
        body = _read_scene_body(Path(child.path))
        body = _rewrite_images(body, image_map=image_map, used_names=used_images)
        body = rewrite_footnote_markers(body, marker_style)
        slug, filename = unique_filename("back", child.title or child.id, child.id)
        page = CompilePage(
            kind="back",
            id=child.id,
            title=child.title or "Back Matter",
            slug=slug,
            filename=filename,
            heading_html=escape_plain(child.title or "Back Matter"),
            body_html=body,
        )
        ir.pages.append(page)
        ir.toc_entries.append(
            TocEntry(kind="back", title=page.title, href=filename)
        )

    # <ol> only when every chapter uses name-only (number_display=title)
    ir.toc_ordered = (
        name_only_chapters > 0 and explicit_label_chapters == 0
    )

    cards = list_cards(project_slug, settings=settings)
    ir.glossary_values = {
        "glossary.characters": build_glossary_html(cards, "character"),
        "glossary.locations": build_glossary_html(cards, "location"),
        "glossary.lore": build_glossary_html(cards, "lore"),
    }

    # Ensure image_map only for files that exist
    cleaned_map: dict[str, str] = {}
    for rel, zip_rel in image_map.items():
        path = root / rel
        if not path.is_file() and rel.startswith("assets/images/"):
            path = root / "assets" / "images" / Path(rel).name
            rel = f"assets/images/{Path(rel).name}"
        if path.is_file():
            cleaned_map[rel] = zip_rel
        else:
            ir.warnings.append(f"Missing image: {rel}")
    ir.image_map = cleaned_map
    return ir


def base_placeholder_values(ir: CompileIR) -> dict[str, str]:
    meta = ir.meta
    values: dict[str, str] = {
        "title": escape_plain(meta.title),
        "projecttitle": escape_plain(meta.project_title),
        "author": escape_plain(meta.author),
        "content_note": escape_plain(meta.content_note),
        "copyright": escape_plain(meta.copyright),
        "year": escape_plain(meta.year),
        "imprint": escape_plain(meta.imprint_name),
        "imprint_logo": imprint_logo_html(meta.imprint_logo_src, meta.imprint_name or "Imprint"),
        "front_matter": ir.front_matter_html,
        "toc": build_toc_html(ir.toc_entries, ordered=ir.toc_ordered),
        "nav_home": '<a class="rq-nav-home" href="index.html">Contents</a>',
    }
    values.update(ir.glossary_values)
    return values
