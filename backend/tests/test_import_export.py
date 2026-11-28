"""`.rquill` import / export tests."""

from __future__ import annotations

import pytest

from app.config import Settings
from app.fs.import_export import (
    ImportConflictError,
    export_project,
    import_project,
)
from app.fs.paths import PROJECT_CONFIG_NAME
from app.fs.project import create_project_layout


def test_export_and_import_create(settings: Settings, user_id: str):
    root = create_project_layout(user_id, title="Export Me", settings=settings)
    slug = root.name
    archive = export_project(slug, settings=settings)
    assert archive.suffix == ".rquill"

    # Remove original, re-import as create.
    import shutil

    shutil.rmtree(root)
    result = import_project(archive, confirm_overwrite=False, settings=settings)
    assert result.slug == slug
    assert result.overwritten is False
    assert (settings.projects_dir / slug / PROJECT_CONFIG_NAME).is_file()


def test_import_conflict_requires_confirm(settings: Settings, user_id: str):
    root = create_project_layout(user_id, title="Conflict Novel", settings=settings)
    slug = root.name
    archive = export_project(slug, settings=settings)

    with pytest.raises(ImportConflictError) as excinfo:
        import_project(archive, confirm_overwrite=False, settings=settings)
    assert excinfo.value.slug == slug
    assert "confirm_overwrite" in excinfo.value.warning

    result = import_project(archive, confirm_overwrite=True, settings=settings)
    assert result.overwritten is True
    assert result.slug == slug
