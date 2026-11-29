# Install & Quick Start

RubyQuill is a local story IDE: a Python FastAPI backend owns the filesystem, and a Vite/React frontend talks to it over HTTP and WebSockets.

## Prerequisites

| Tool | Version | Notes |
|------|---------|--------|
| **Python** | 3.12+ | 3.13+ preferred (`uuid.uuid7` is native; 3.12 uses a thin helper) |
| **Node.js** | 20.19+ or 22.12+ | Required by Vite 8 (`frontend/package.json` `engines`) |
| **npm** | (comes with Node) | Used for the frontend |
| **Git** | any recent | Required — every project is a git repo with auto-checkpoints |

Optional later (not required for Milestones 1–2):

- **Pandoc** — manuscript export (`.docx` / `.odt` / `.epub`) in Milestone 4
- **Hunspell** — spellcheck dictionaries in Milestone 3

Clone the repo first:

```bash
git clone <repo-url> RubyQuill
cd RubyQuill
```

---

## 1. Backend

```bash
cd backend
python3.12 -m venv .venv   # or: python3 -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

Start the API (from `backend/`, with the venv active):

```bash
uvicorn app.main:app --reload --app-dir .
```

- API base: http://127.0.0.1:8000  
- OpenAPI docs: http://127.0.0.1:8000/docs  
- Health check: http://127.0.0.1:8000/api/health  

On first launch the backend writes default config if missing (see [Configuration](#3-configuration)).

### Tests

```bash
cd backend
source .venv/bin/activate
pytest -q
```

---

## 2. Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

- App: http://127.0.0.1:5173  
- Vite proxies `/api` and `/ws` to `http://127.0.0.1:8000`

Keep the backend running while you use the UI.

### Production-style build (optional)

```bash
cd frontend
npm run build
npm run preview   # serves dist on :4173; still needs the backend on :8000
```

CORS already allows `localhost` / `127.0.0.1` on ports **5173** and **4173**.

---

## 3. Configuration

App-wide settings live in TOML (created automatically on first backend start):

| Path | Purpose |
|------|---------|
| `$XDG_CONFIG_HOME/RubyQuill/config.toml` | App config (fallback `~/.config/RubyQuill/config.toml`) |
| `$XDG_DATA_HOME/RubyQuill/` | Default projects directory (fallback `~/.local/share/RubyQuill/`) |

Example `config.toml`:

```toml
projects_dir = "/home/you/.local/share/RubyQuill"
lock_stale_seconds = 1800
wal_checkpoint_interval_seconds = 30
git_auto_commit_interval_seconds = 600
```

| Key | Default | Meaning |
|-----|---------|---------|
| `projects_dir` | `$XDG_DATA_HOME/RubyQuill` | Where manuscript folders live |
| `lock_stale_seconds` | `1800` (30 min) | When a session lock is considered abandoned |
| `wal_checkpoint_interval_seconds` | `30` | How often dirty scenes flush HTML to disk |
| `git_auto_commit_interval_seconds` | `600` (10 min) | Periodic git auto-checkpoint interval |

You can also change these via `GET` / `PUT` `/api/config` (see the docs UI).

Projects are stored as directories under `projects_dir`, named with a **URL-encoded slug** of the title (e.g. `My Novel` → `My%20Novel`).

---

## 4. First session

1. Start **backend**, then **frontend** (sections above).
2. Open http://127.0.0.1:5173.
3. Enter a title and create a project, or open an existing one.
4. Use the IDE: **Binder** (~22%) | **Editor** (~50%) | **Story Bible Inspector** (~28%).  
   Toggle the inspector with the toolbar or `Ctrl+\`.
5. Edit in the TipTap canvas — steps stream to the WAL; checkpoints write HTML every ~30s (or on save / scene switch).
6. Closing cleanly (or waiting for the git interval) creates auto-checkpoint commits in that project’s `.git`.

Session locking: the first tab that opens a project holds `.rq.lock`. A second tab opens **read-only** until you force-acquire the lock or the lock goes stale.

---

## 5. Backup & restore

- **Backup:** `GET /api/projects/{slug}/backup` → download a `.rquill` zip (project dir without `.rq.lock`).
- **Restore:** `POST /api/projects/restore` with the archive. If the slug already exists you get **409** unless `confirm_overwrite=true`.

Archives must contain `rq.project_config.json`.

---

## 6. Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Frontend shows API / network errors | Backend not running or wrong port | Start uvicorn on `:8000`; confirm http://127.0.0.1:8000/api/health |
| `git` / project create fails | Git not on `PATH` | Install Git and retry |
| Port 5173 or 8000 in use | Another process bound | Stop the other process, or change Vite/uvicorn ports (update CORS if you change frontend origin) |
| Stuck read-only | Another session holds the lock | Use **Force Acquire Lock**, wait for stale timeout, or delete `.rq.lock` only if you know no other writer is active |
| Config / projects in unexpected places | `XDG_*` env vars | Check `XDG_CONFIG_HOME` and `XDG_DATA_HOME`, or set `projects_dir` in `config.toml` |

---

## Related docs

- [`README.md`](./README.md) — overview and API surface summary  
- [`SPEC.md`](./SPEC.md) — architecture, on-disk layout, WAL/lock/export design  

Publisher: [Gemstone Software](https://gemstone.software) · Site: [rubyquill.org](https://rubyquill.org)
