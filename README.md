# RubyQuill

Local filesystem-first story IDE for drafting, worldbuilding, and manuscript export.

See [`SPEC.md`](./SPEC.md) for the full architecture. This repo includes **Milestone 1** (filesystem engine, XDG config, WAL, backup/restore) and **Milestone 2** (3-pane IDE: Binder | TipTap | collapsible Inspector, DnD reorder, metrics, custom nodes).

## Stack

- **Backend:** Python **3.12+** / FastAPI / WebSockets  
  (stdlib `uuid.uuid7()` arrives in 3.13 — a thin `app.uuid7` helper is used until then)
- **Frontend:** React 18 + TypeScript + Vite 8 + TipTap 3 + Tailwind (editor UI in Milestone 2)
- **Storage:** Flat HTML + JSON under a configurable `projects_dir` (default `$XDG_DATA_HOME/RubyQuill`)
- **App config:** `$XDG_CONFIG_HOME/RubyQuill/config.toml`

## Quick start

Full prerequisites, config, first session, and troubleshooting: **[`INSTALL.md`](./INSTALL.md)**.

```bash
# Backend (terminal 1)
cd backend
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --app-dir .

# Frontend (terminal 2) — Node 20.19+ or 22.12+
cd frontend
npm install && npm run dev
```

- App: http://127.0.0.1:5173 (proxies `/api` and `/ws` to the backend)
- API docs: http://127.0.0.1:8000/docs
- IDE layout: Binder (~22%) | Editor (~50%) | Story Bible Inspector (~28%, collapsible via toolbar or `Ctrl+\`)

```bash
cd backend && source .venv/bin/activate && pytest -q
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
| PATCH | `/api/projects/{slug}/scenes/{scene_id}/meta` | Update scene sidecar metadata |
| WS | `/ws/projects/{slug}` | Heartbeat + WAL + checkpoint streaming |

Publisher: [Gemstone Software](https://gemstone.software) · Site: [rubyquill.org](https://rubyquill.org)
