"""Path helpers for XDG projects_dir + URL-encoded slugs."""

from __future__ import annotations

from pathlib import Path
from urllib.parse import quote, unquote

from app.config import Settings, get_settings

PROJECT_CONFIG_NAME = "rq.project_config.json"


def title_to_slug(title: str) -> str:
    """URL-encode a project title for use as a directory / API slug.

    Spaces become ``%20`` so ``My Novel`` and ``My_Novel`` remain distinct.
    """
    cleaned = title.strip()
    if not cleaned:
        raise ValueError("Project title must not be empty")
    slug = quote(cleaned, safe="")
    validate_slug(slug)
    return slug


def normalize_api_slug(path_param: str) -> str:
    """Re-quote a Starlette-decoded path segment to the on-disk slug form."""
    # Starlette may decode %20 -> space once; re-encode with the same rules.
    return title_to_slug(unquote(path_param))


def validate_slug(slug: str) -> None:
    if not slug or slug in {".", ".."}:
        raise ValueError("Invalid project slug")
    if "/" in slug or "\\" in slug or "\0" in slug:
        raise ValueError("Invalid project slug")


def projects_root(settings: Settings | None = None) -> Path:
    root = (settings or get_settings()).projects_dir
    root.mkdir(parents=True, exist_ok=True)
    return root


def project_root(slug: str, settings: Settings | None = None) -> Path:
    validate_slug(slug)
    return projects_root(settings) / slug


def resolve_project(
    slug: str,
    settings: Settings | None = None,
    *,
    must_exist: bool = True,
) -> Path:
    path = project_root(slug, settings)
    if must_exist and not path.is_dir():
        raise FileNotFoundError(f"Project not found: {slug}")
    if must_exist and not (path / PROJECT_CONFIG_NAME).is_file():
        raise FileNotFoundError(f"Project config missing: {slug}")
    return path


def project_config_path(slug: str, settings: Settings | None = None) -> Path:
    return resolve_project(slug, settings) / PROJECT_CONFIG_NAME
