"""Seed / migrate project export template packs."""

from __future__ import annotations

import shutil
from pathlib import Path

STOCK_BOOK = Path(__file__).resolve().parent / "templates" / "book"


def stock_book_dir() -> Path:
    return STOCK_BOOK


def project_book_templates_dir(project_root: Path) -> Path:
    return project_root / "export" / "templates" / "book"


def ensure_export_layout(project_root: Path) -> bool:
    """Copy stock book templates if missing. Returns True if anything changed."""
    changed = False
    dest = project_book_templates_dir(project_root)
    if not dest.is_dir() or not (dest / "index.html").is_file():
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.exists():
            shutil.rmtree(dest)
        shutil.copytree(STOCK_BOOK, dest)
        changed = True
    else:
        # Ensure styles.css / page.html exist for older partial seeds
        for name in ("index.html", "page.html", "styles.css"):
            src = STOCK_BOOK / name
            target = dest / name
            if src.is_file() and not target.is_file():
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, target)
                changed = True
        partial_src = STOCK_BOOK / "partials" / "toc.html"
        partial_dest = dest / "partials" / "toc.html"
        if partial_src.is_file() and not partial_dest.is_file():
            partial_dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(partial_src, partial_dest)
            changed = True

    exports = project_root / "_exports"
    if not exports.is_dir():
        exports.mkdir(parents=True, exist_ok=True)
        (exports / "jobs").mkdir(parents=True, exist_ok=True)
        changed = True
    return changed
