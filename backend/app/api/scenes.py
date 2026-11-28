"""Scene REST endpoints — load, checkpoint, WAL steps."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.fs.scenes import SceneService

router = APIRouter(prefix="/api/projects/{project_id}/scenes", tags=["scenes"])


class CheckpointBody(BaseModel):
    body_html: str
    title: Optional[str] = None
    git_commit: bool = False
    summary: str = "manual checkpoint"


class StepsBody(BaseModel):
    steps: list[dict[str, Any]] = Field(default_factory=list)
    parent_checkpoint: Optional[str] = None


@router.get("/{scene_id}")
def get_scene(project_id: str, scene_id: str) -> dict[str, Any]:
    user = get_current_user()
    try:
        doc = SceneService().load(user["id"], project_id, scene_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {
        "id": doc.id,
        "title": doc.title,
        "html": doc.html,
        "body_html": doc.body_html,
        "meta": doc.meta,
        "html_path": doc.html_path,
        "meta_path": doc.meta_path,
        "last_checkpoint_id": doc.last_checkpoint_id,
        "recovery_steps": doc.recovery_steps,
    }


@router.post("/{scene_id}/checkpoint")
def checkpoint_scene(
    project_id: str,
    scene_id: str,
    body: CheckpointBody,
) -> dict[str, Any]:
    user = get_current_user()
    try:
        result = SceneService().checkpoint(
            user["id"],
            project_id,
            scene_id,
            body_html=body.body_html,
            title=body.title,
            git_commit=body.git_commit,
            summary=body.summary,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return result


@router.post("/{scene_id}/wal/steps")
def append_wal_steps(
    project_id: str,
    scene_id: str,
    body: StepsBody,
) -> dict[str, Any]:
    user = get_current_user()
    try:
        entry = SceneService().append_steps(
            user["id"],
            project_id,
            scene_id,
            steps=body.steps,
            parent_checkpoint=body.parent_checkpoint,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"entry": entry}
