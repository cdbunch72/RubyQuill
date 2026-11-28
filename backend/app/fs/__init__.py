"""Filesystem engine: projects, trees, locks, WAL, git."""

from app.fs.atomic import atomic_write_text, pretty_print_scene_html
from app.fs.gitops import auto_commit
from app.fs.lock import ForceAcquireResult, LockInfo, LockService
from app.fs.project import ProjectService, create_project_layout
from app.fs.scenes import SceneService
from app.fs.tree import ManuscriptTree, load_manuscript_tree
from app.fs.wal import WalService

__all__ = [
    "ForceAcquireResult",
    "LockInfo",
    "LockService",
    "ManuscriptTree",
    "ProjectService",
    "SceneService",
    "WalService",
    "atomic_write_text",
    "auto_commit",
    "create_project_layout",
    "load_manuscript_tree",
    "pretty_print_scene_html",
]
