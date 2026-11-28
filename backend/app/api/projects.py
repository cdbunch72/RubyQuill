"""Project REST endpoints."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.fs.gitops import auto_commit
from app.fs.lock import LockService
from app.fs.project import ProjectService
from app.fs.tree import load_manuscript_tree, reorder_children
from app.fs.paths import resolve_project

router = APIRouter(prefix="/api/projects", tags=["projects"])


class CreateProjectBody(BaseModel):
    title: str = Field(default="Untitled Manuscript", min_length=1)


class OpenProjectBody(BaseModel):
    session_id: Optional[str] = None


class ForceLockBody(BaseModel):
    session_id: Optional[str] = None


class HeartbeatBody(BaseModel):
    session_id: str


class ReleaseLockBody(BaseModel):
    session_id: str


class ReorderBody(BaseModel):
    folder_relpath: str
    order: list[str]


class CommitBody(BaseModel):
    summary: str = "manual checkpoint"


@router.get("")
def list_projects() -> dict[str, Any]:
    user = get_current_user()
    projects = ProjectService().list_projects(user["id"])
    return {"user_id": user["id"], "projects": projects}


@router.post("")
def create_project(body: CreateProjectBody) -> dict[str, Any]:
    user = get_current_user()
    project = ProjectService().create(user["id"], body.title)
    return {"project": project}


@router.get("/{project_id}")
def get_project(project_id: str) -> dict[str, Any]:
    user = get_current_user()
    try:
        project = ProjectService().get(user["id"], project_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"project": project}


@router.post("/{project_id}/open")
def open_project(project_id: str, body: OpenProjectBody) -> dict[str, Any]:
    user = get_current_user()
    try:
        resolve_project(user["id"], project_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    result = LockService().open_project(user["id"], project_id, body.session_id)
    tree = load_manuscript_tree(user["id"], project_id)
    return {
        "mode": result.mode,
        "owned_by_caller": result.owned_by_caller,
        "message": result.message,
        "lock": result.lock.to_dict(),
        "tree": tree.to_dict(),
    }


@router.post("/{project_id}/lock/force")
def force_lock(project_id: str, body: ForceLockBody) -> dict[str, Any]:
    user = get_current_user()
    result = LockService().force_acquire(user["id"], project_id, body.session_id)
    return {
        "lock": result.lock.to_dict(),
        "previous": result.previous.to_dict() if result.previous else None,
    }


@router.post("/{project_id}/lock/heartbeat")
def heartbeat(project_id: str, body: HeartbeatBody) -> dict[str, Any]:
    user = get_current_user()
    try:
        lock = LockService().heartbeat(user["id"], project_id, body.session_id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    return {"lock": lock.to_dict()}


@router.post("/{project_id}/lock/release")
def release_lock(project_id: str, body: ReleaseLockBody) -> dict[str, Any]:
    user = get_current_user()
    ok = LockService().release(user["id"], project_id, body.session_id)
    if not ok:
        raise HTTPException(status_code=403, detail="Session does not hold the lock")
    return {"released": True}


@router.get("/{project_id}/tree")
def get_tree(project_id: str) -> dict[str, Any]:
    user = get_current_user()
    try:
        tree = load_manuscript_tree(user["id"], project_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return tree.to_dict()


@router.put("/{project_id}/tree/reorder")
def reorder(project_id: str, body: ReorderBody) -> dict[str, Any]:
    user = get_current_user()
    root = resolve_project(user["id"], project_id)
    folder = (root / body.folder_relpath).resolve()
    if not str(folder).startswith(str(root.resolve())):
        raise HTTPException(status_code=400, detail="Invalid folder path")
    try:
        meta = reorder_children(folder, body.order)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"folder": meta}


@router.post("/{project_id}/git/commit")
def git_commit(project_id: str, body: CommitBody) -> dict[str, Any]:
    user = get_current_user()
    try:
        result = auto_commit(user["id"], project_id, summary=body.summary)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {
        "committed": result.committed,
        "message": result.message,
        "sha": result.sha,
    }
