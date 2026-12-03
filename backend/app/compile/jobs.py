"""On-disk compile jobs + thread offload."""

from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.compile.hub import publish_threadsafe
from app.compile.profiles.book import compile_html_to_zip
from app.compile.seed import ensure_export_layout
from app.config import Settings, get_settings
from app.fs.atomic import atomic_write_text
from app.fs.paths import resolve_project
from app.uuid7 import uuid7_str

_active_lock = threading.Lock()
_active_jobs: dict[str, str] = {}  # slug -> job_id
_threads: dict[str, threading.Thread] = {}


class CompileBusyError(RuntimeError):
    def __init__(self, job_id: str) -> None:
        super().__init__(f"Compile already running: {job_id}")
        self.job_id = job_id


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _jobs_dir(root: Path) -> Path:
    path = root / "_exports" / "jobs"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _job_path(root: Path, job_id: str) -> Path:
    return _jobs_dir(root) / f"{job_id}.json"


def _write_job(root: Path, job: dict[str, Any]) -> None:
    path = _job_path(root, job["id"])
    atomic_write_text(
        path, json.dumps(job, indent=2, ensure_ascii=False) + "\n"
    )


def get_job(
    project_slug: str,
    job_id: str,
    *,
    settings: Settings | None = None,
) -> dict[str, Any]:
    root = resolve_project(project_slug, settings)
    path = _job_path(root, job_id)
    if not path.is_file():
        raise FileNotFoundError(f"Compile job not found: {job_id}")
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def _update_job(root: Path, job: dict[str, Any], **patch: Any) -> dict[str, Any]:
    job.update(patch)
    job["updated_at"] = _now_iso()
    _write_job(root, job)
    return job


def run_html_compile_job(
    project_slug: str,
    job_id: str,
    *,
    settings: Settings | None = None,
) -> dict[str, Any]:
    settings = settings or get_settings()
    root = resolve_project(project_slug, settings)
    ensure_export_layout(root)
    job = get_job(project_slug, job_id, settings=settings)

    def progress(percent: int, message: str) -> None:
        _update_job(
            root,
            job,
            status="running",
            percent=percent,
            message=message,
        )
        publish_threadsafe(
            project_slug,
            {
                "type": "compile_progress",
                "job_id": job_id,
                "status": "running",
                "percent": percent,
                "message": message,
            },
        )

    try:
        _update_job(root, job, status="running", percent=1, message="Starting")
        publish_threadsafe(
            project_slug,
            {
                "type": "compile_progress",
                "job_id": job_id,
                "status": "running",
                "percent": 1,
                "message": "Starting",
            },
        )
        result = compile_html_to_zip(
            project_slug, job_id, settings=settings, progress=progress
        )
        _update_job(
            root,
            job,
            status="done",
            percent=100,
            message="Done",
            artifact_name=result.get("artifact_name"),
            artifact_path=result.get("artifact_path"),
            error=None,
        )
        publish_threadsafe(
            project_slug,
            {
                "type": "compile_progress",
                "job_id": job_id,
                "status": "done",
                "percent": 100,
                "message": "Done",
                "artifact_name": result.get("artifact_name"),
            },
        )
        return job
    except Exception as exc:
        _update_job(
            root,
            job,
            status="error",
            message=str(exc),
            error=str(exc),
        )
        publish_threadsafe(
            project_slug,
            {
                "type": "compile_progress",
                "job_id": job_id,
                "status": "error",
                "percent": job.get("percent") or 0,
                "message": str(exc),
                "error": str(exc),
            },
        )
        raise
    finally:
        with _active_lock:
            if _active_jobs.get(project_slug) == job_id:
                _active_jobs.pop(project_slug, None)
            _threads.pop(job_id, None)


def start_html_compile(
    project_slug: str,
    *,
    profile: str = "book",
    settings: Settings | None = None,
) -> dict[str, Any]:
    settings = settings or get_settings()
    root = resolve_project(project_slug, settings)
    ensure_export_layout(root)

    with _active_lock:
        existing = _active_jobs.get(project_slug)
        if existing:
            raise CompileBusyError(existing)
        job_id = uuid7_str()
        job = {
            "id": job_id,
            "project_slug": project_slug,
            "targets": ["html"],
            "profile": profile or "book",
            "status": "queued",
            "percent": 0,
            "message": "Queued",
            "artifact_name": None,
            "artifact_path": None,
            "error": None,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        }
        _write_job(root, job)
        _active_jobs[project_slug] = job_id

        thread = threading.Thread(
            target=run_html_compile_job,
            args=(project_slug, job_id),
            kwargs={"settings": settings},
            name=f"compile-{job_id}",
            daemon=True,
        )
        _threads[job_id] = thread
        thread.start()

    return job


def artifact_path_for_job(
    project_slug: str,
    job_id: str,
    *,
    settings: Settings | None = None,
) -> Path:
    job = get_job(project_slug, job_id, settings=settings)
    raw = job.get("artifact_path")
    if not raw:
        raise FileNotFoundError("Compile artifact not ready")
    path = Path(raw)
    root = resolve_project(project_slug, settings).resolve()
    resolved = path.resolve()
    if not str(resolved).startswith(str(root)):
        raise ValueError("Invalid artifact path")
    if not resolved.is_file():
        raise FileNotFoundError("Compile artifact missing")
    return resolved
