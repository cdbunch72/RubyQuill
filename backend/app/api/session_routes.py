"""App-wide browser session cookie + XDG store."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field

from app.fs.sessions import COOKIE_NAME, ensure_session, touch_session

router = APIRouter(prefix="/api/session", tags=["session"])


class SessionTouchBody(BaseModel):
    active_tab_id: Optional[str] = None
    open_project_slug: Optional[str] = None
    clear_project: bool = False


def _set_cookie(response: Response, session_id: str) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=session_id,
        httponly=True,
        samesite="lax",
        path="/",
        max_age=60 * 60 * 24 * 365,
    )


@router.get("")
@router.post("")
def get_or_create_session(request: Request, response: Response) -> dict[str, Any]:
    cookie_sid = request.cookies.get(COOKIE_NAME)
    doc = ensure_session(cookie_sid)
    _set_cookie(response, doc["session_id"])
    return {"session": doc}


@router.patch("")
def patch_session(
    request: Request, response: Response, body: SessionTouchBody
) -> dict[str, Any]:
    cookie_sid = request.cookies.get(COOKIE_NAME)
    doc = ensure_session(cookie_sid)
    doc = touch_session(
        doc["session_id"],
        active_tab_id=body.active_tab_id,
        open_project_slug=body.open_project_slug,
        clear_project=body.clear_project,
    )
    _set_cookie(response, doc["session_id"])
    return {"session": doc}
