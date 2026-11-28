"""Auth stubs for v0.1 — real auth lands in v0.5 / v1.5."""

from __future__ import annotations

from typing import TypedDict

from app.config import DEFAULT_USER_ID


class CurrentUser(TypedDict):
    id: str
    role: str


def get_current_user() -> CurrentUser:
    """v0.1 stub: always return the local owner account."""
    return {"id": DEFAULT_USER_ID, "role": "owner"}
