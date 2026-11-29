"""`.rquill` zip backup / restore."""

from __future__ import annotations

import json
import shutil
import tempfile
import zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, BinaryIO

from app.config import Settings, get_settings
from app.fs.paths import (
    PROJECT_CONFIG_NAME,
    project_root,
    projects_root,
    title_to_slug,
)


class RestoreConflictError(Exception):
    """Raised when restore would overwrite without confirmation."""

    def __init__(self, message: str, *, path: str, title: str, slug: str) -> None:
        super().__init__(message)
        self.path = path
        self.title = title
        self.slug = slug
        self.warning = message


class RestoreValidationError(Exception):
    """Archive is not a valid RubyQuill project backup."""


@dataclass
class RestoreResult:
    slug: str
    title: str
    path: str
    overwritten: bool
    config: dict[str, Any]


def backup_project(
    project_slug: str,
    settings: Settings | None = None,
) -> Path:
    """Zip a project directory (excluding `.rq.lock`) into a temp `.rquill` backup."""
    settings = settings or get_settings()
    root = project_root(project_slug, settings)
    if not (root / PROJECT_CONFIG_NAME).is_file():
        raise FileNotFoundError(f"Project not found: {project_slug}")

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = Path(tempfile.mkstemp(prefix=f"{project_slug}_", suffix=f"_{stamp}.rquill")[1])
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for path in root.rglob("*"):
            if not path.is_file():
                continue
            if path.name == ".rq.lock":
                continue
            arcname = path.relative_to(root).as_posix()
            zf.write(path, arcname)
    return out


def restore_project(
    archive: Path | BinaryIO,
    *,
    confirm_overwrite: bool = False,
    new_title: str | None = None,
    settings: Settings | None = None,
) -> RestoreResult:
    """Restore a `.rquill` backup into projects_dir.

    Requires ``rq.project_config.json``. If the target slug exists and
    ``confirm_overwrite`` is false, raises ``RestoreConflictError``.
    Pass ``new_title`` to restore-as a new project (new slug) without overwrite.
    """
    settings = settings or get_settings()
    projects_root(settings)

    with tempfile.TemporaryDirectory(prefix="rq-restore-") as tmp:
        tmp_path = Path(tmp)
        extract_dir = tmp_path / "extracted"
        extract_dir.mkdir()
        _extract_archive(archive, extract_dir)
        project_src = _find_project_root(extract_dir)
        config = _read_project_config(project_src)

        if new_title and new_title.strip():
            title = new_title.strip()
            slug = title_to_slug(title)
            config["title"] = title
        else:
            title = str(config.get("title") or "Restored Project").strip()
            slug = str(config.get("slug") or title_to_slug(title))
            if config.get("slug"):
                try:
                    from app.fs.paths import validate_slug

                    validate_slug(slug)
                except ValueError:
                    slug = title_to_slug(title)
            else:
                slug = title_to_slug(title)
                config["slug"] = slug

        lock = project_src / ".rq.lock"
        if lock.exists():
            lock.unlink()

        target = project_root(slug, settings)
        overwritten = False
        if target.exists():
            if new_title and new_title.strip():
                raise FileExistsError(
                    f"Project already exists for title '{title}' ({slug})"
                )
            if not confirm_overwrite:
                raise RestoreConflictError(
                    (
                        f"Project already exists at {target}. "
                        "Re-restore with confirm_overwrite=true to delete and replace, "
                        "or pass new_title to restore as a new project."
                    ),
                    path=str(target),
                    title=str(config.get("title", title)),
                    slug=slug,
                )
            shutil.rmtree(target)
            overwritten = True

        config["slug"] = slug
        config["title"] = title
        config_path = project_src / PROJECT_CONFIG_NAME
        config_path.write_text(
            json.dumps(config, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

        staging = target.with_name(target.name + ".restoring.tmp")
        if staging.exists():
            shutil.rmtree(staging)
        shutil.copytree(project_src, staging)
        staging.rename(target)

        return RestoreResult(
            slug=slug,
            title=str(config.get("title", title)),
            path=str(target),
            overwritten=overwritten,
            config=config,
        )


def _extract_archive(archive: Path | BinaryIO, dest: Path) -> None:
    try:
        with zipfile.ZipFile(archive, "r") as zf:
            _safe_extract(zf, dest)
    except zipfile.BadZipFile as exc:
        raise RestoreValidationError("Not a valid .rquill zip archive") from exc


def _safe_extract(zf: zipfile.ZipFile, dest: Path) -> None:
    dest = dest.resolve()
    for info in zf.infolist():
        name = info.filename
        if name.startswith("/") or ".." in Path(name).parts:
            raise RestoreValidationError(f"Unsafe path in archive: {name}")
        target = (dest / name).resolve()
        if not str(target).startswith(str(dest)):
            raise RestoreValidationError(f"Unsafe path in archive: {name}")
    zf.extractall(dest)


def _find_project_root(extracted: Path) -> Path:
    direct = extracted / PROJECT_CONFIG_NAME
    if direct.is_file():
        return extracted
    children = [p for p in extracted.iterdir() if not p.name.startswith(".")]
    if len(children) == 1 and children[0].is_dir():
        nested = children[0] / PROJECT_CONFIG_NAME
        if nested.is_file():
            return children[0]
    for path in extracted.rglob(PROJECT_CONFIG_NAME):
        return path.parent
    raise RestoreValidationError(
        f"Archive missing required {PROJECT_CONFIG_NAME}"
    )


def _read_project_config(project_src: Path) -> dict[str, Any]:
    path = project_src / PROJECT_CONFIG_NAME
    if not path.is_file():
        raise RestoreValidationError(f"Archive missing required {PROJECT_CONFIG_NAME}")
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, dict):
        raise RestoreValidationError("Invalid project config")
    return data
