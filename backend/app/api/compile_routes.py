"""Compile / export job endpoints."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from app.compile.jobs import (
    CompileBusyError,
    artifact_path_for_job,
    get_job,
    start_html_compile,
)
from app.fs.paths import normalize_api_slug
from app.fs.project import ProjectService

router = APIRouter(prefix="/api/projects/{slug}/compile", tags=["compile"])


class CompileStartBody(BaseModel):
    targets: list[str] = Field(default_factory=lambda: ["html"])
    profile: Optional[str] = "book"


def _slug_param(raw: str) -> str:
    try:
        return normalize_api_slug(raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("")
def start_compile(slug: str, body: CompileStartBody) -> JSONResponse:
    project_slug = _slug_param(slug)
    try:
        ProjectService().get(project_slug)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    targets = [t.lower().strip() for t in (body.targets or ["html"])]
    if targets != ["html"] and set(targets) != {"html"}:
        unsupported = [t for t in targets if t != "html"]
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported compile targets in this release: {unsupported}. Only html is available.",
        )

    try:
        job = start_html_compile(project_slug, profile=body.profile or "book")
    except CompileBusyError as exc:
        raise HTTPException(
            status_code=409,
            detail={"message": str(exc), "job_id": exc.job_id},
        ) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return JSONResponse(
        status_code=202,
        content={"job_id": job["id"], "job": job},
    )


@router.get("/{job_id}")
def compile_job_status(slug: str, job_id: str) -> dict[str, Any]:
    project_slug = _slug_param(slug)
    try:
        job = get_job(project_slug, job_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"job": job}


@router.get("/{job_id}/download")
def compile_job_download(slug: str, job_id: str) -> FileResponse:
    project_slug = _slug_param(slug)
    try:
        job = get_job(project_slug, job_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    if job.get("status") != "done":
        raise HTTPException(status_code=409, detail="Compile not finished")
    try:
        path = artifact_path_for_job(project_slug, job_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    filename = job.get("artifact_name") or path.name
    return FileResponse(
        path,
        media_type="application/zip",
        filename=filename,
    )
