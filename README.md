# RubyQuill

Local filesystem-first story IDE for drafting, worldbuilding, and manuscript export.

See [`SPEC.md`](./SPEC.md) for the full architecture. This repo is at **Milestone 1**: backend filesystem engine (UUIDv7, binder tree, session lock, WAL, atomic checkpoints, Git auto-commit) plus a Vite/React shell.

## Stack

- **Backend:** Python 3.9+ / FastAPI / WebSockets
- **Frontend:** React + TypeScript + Vite + Tailwind (editor UI in Milestone 2)
- **Storage:** Flat HTML + JSON under `workspaces/{user_id}/{project_uuid7}/`

## Quick start

### Backend

```bash
cd backend
python3 -m venv .venv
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
| GET | `/api/health` | Liveness |
| GET/POST | `/api/projects` | List / create projects |
| POST | `/api/projects/{id}/open` | Acquire `.rq.lock` + load binder tree |
| POST | `/api/projects/{id}/lock/heartbeat` | Lock heartbeat |
| POST | `/api/projects/{id}/lock/force` | Force-acquire lock |
| GET | `/api/projects/{id}/scenes/{scene_id}` | Load scene + WAL recovery steps |
| POST | `/api/projects/{id}/scenes/{scene_id}/wal/steps` | Append ProseMirror steps |
| POST | `/api/projects/{id}/scenes/{scene_id}/checkpoint` | Atomic HTML checkpoint |
| WS | `/ws/projects/{id}` | Heartbeat + WAL + checkpoint streaming |

Publisher: [Gemstone Software](https://gemstone.software) · Site: [rubyquill.org](https://rubyquill.org)
