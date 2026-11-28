# RubyQuill

Local filesystem-first story IDE for drafting, worldbuilding, and manuscript export.

See [`SPEC.md`](./SPEC.md) for the full architecture. This repo is at **Milestone 1**: backend filesystem engine (UUIDv7, binder tree, session lock, WAL, atomic checkpoints, Git auto-commit, XDG config, `.rquill` backup/restore) plus a Vite/React shell.

## Stack

- **Backend:** Python **3.12+** / FastAPI / WebSockets  
  (stdlib `uuid.uuid7()` arrives in 3.13 — a thin `app.uuid7` helper is used until then)
- **Frontend:** React + TypeScript + Vite + Tailwind (editor UI in Milestone 2)
- **Storage:** Flat HTML + JSON under a configurable `projects_dir` (default `$XDG_DATA_HOME/RubyQuill`)
- **App config:** `$XDG_CONFIG_HOME/RubyQuill/config.toml`

## Quick start

### Backend

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --app-dir .
```

API docs: http://127.0.0.1:8000/docs

### Frontend

```bash
cd frontend
npm install
npm run dev
```

App: http://127.0.0.1:5173 (proxies `/api` and `/ws` to the backend)

### Tests

```bash
cd backend
source .venv/bin/activate
pytest -q
```

## Milestone 1 API surface

| Method | Path | Purpose |
|--------|------|---------|
| GET/PUT | `/api/config` | Read/update app TOML (`projects_dir`, lock timeout, …) |
| GET | `/api/health` | Liveness |
| GET/POST | `/api/projects` | List / create projects (slug = URL-encoded title) |
| POST | `/api/projects/restore` | Restore `.rquill` backup (`confirm_overwrite` for delete-and-replace) |
| GET | `/api/projects/{slug}/backup` | Download `.rquill` backup |
| POST | `/api/projects/{slug}/open` | Acquire `.rq.lock` + load binder tree |
| POST | `/api/projects/{slug}/lock/heartbeat` | Lock heartbeat |
| POST | `/api/projects/{slug}/lock/force` | Force-acquire lock |
| GET | `/api/projects/{slug}/scenes/{scene_id}` | Load scene + WAL recovery steps |
| POST | `/api/projects/{slug}/scenes/{scene_id}/wal/steps` | Append ProseMirror steps |
| POST | `/api/projects/{slug}/scenes/{scene_id}/checkpoint` | Atomic HTML checkpoint |
| WS | `/ws/projects/{slug}` | Heartbeat + WAL + checkpoint streaming |

Publisher: [Gemstone Software](https://gemstone.software) · Site: [rubyquill.org](https://rubyquill.org)
