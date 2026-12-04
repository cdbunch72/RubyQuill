"""RubyQuill FastAPI application entrypoint."""

from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app import __version__
from app.api import (
    assets,
    compile_routes,
    config_routes,
    fonts_routes,
    lore,
    preferences,
    projects,
    scenes,
    session_routes,
    spellcheck,
    ws,
)
from app.compile.hub import set_event_loop
from app.config import get_settings


def _resolve_static_dir() -> Path | None:
    raw = os.environ.get("RUBYQUILL_STATIC_DIR")
    path = Path(raw).expanduser() if raw else Path(__file__).resolve().parent / "static"
    if path.is_dir() and (path / "index.html").is_file():
        return path
    return None


app = FastAPI(
    title="RubyQuill",
    description="Local filesystem-first story IDE backend",
    version=__version__,
)

settings = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(config_routes.router)
app.include_router(preferences.router)
app.include_router(session_routes.router)
app.include_router(projects.router)
app.include_router(assets.router)
app.include_router(fonts_routes.router)
app.include_router(scenes.router)
app.include_router(lore.router)
app.include_router(spellcheck.router)
app.include_router(compile_routes.router)
app.include_router(ws.router)


@app.on_event("startup")
async def _capture_loop() -> None:
    import asyncio

    set_event_loop(asyncio.get_running_loop())


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "version": __version__}


@app.get("/api/me")
def me() -> dict[str, object]:
    from app.auth import get_current_user

    return {"user": get_current_user()}


# Mount SPA last so /api and /ws keep precedence. Absent in pure-API dev.
_static_dir = _resolve_static_dir()
if _static_dir is not None:
    app.mount(
        "/",
        StaticFiles(directory=str(_static_dir), html=True),
        name="spa",
    )
