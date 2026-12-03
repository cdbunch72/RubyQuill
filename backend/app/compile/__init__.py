"""Manuscript compile: IR, placeholders, HTML book profile, jobs."""

from __future__ import annotations

__all__ = [
    "CompileBusyError",
    "get_job",
    "run_html_compile_job",
    "start_html_compile",
]


def __getattr__(name: str):
    if name in __all__:
        from app.compile import jobs as _jobs

        return getattr(_jobs, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
