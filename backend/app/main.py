"""RubyQuill FastAPI application entrypoint."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.api import (
    assets,
    config_routes,
    fonts_routes,
    lore,
    projects,
    scenes,
    session_routes,
    spellcheck,
    ws,
)
from app.config import get_settings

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
app.include_router(session_routes.router)
app.include_router(projects.router)
app.include_router(assets.router)
app.include_router(fonts_routes.router)
app.include_router(scenes.router)
app.include_router(lore.router)
app.include_router(spellcheck.router)
app.include_router(ws.router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "version": __version__}


@app.get("/api/me")
def me() -> dict[str, object]:
    from app.auth import get_current_user

    return {"user": get_current_user()}
