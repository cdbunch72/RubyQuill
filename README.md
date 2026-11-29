# RubyQuill

Local filesystem-first story IDE for drafting, worldbuilding, and manuscript export.

See [`SPEC.md`](./SPEC.md) for the full architecture. This repo includes **Milestone 1** (filesystem engine, XDG config, WAL, backup/restore), **Milestone 2** (3-pane IDE: Binder | TipTap | collapsible Inspector, DnD reorder, metrics, custom nodes), **Milestone 2.5** (editor toolbar, named styles, bundled fonts + project Google Fonts, lists/tables, image asset picker), and **Milestone 3** (Story Bible CRUD, lore highlighting + HoverCards, BFS context, Hunspell spellcheck).

## Stack

- **Backend:** Python **3.12+** / FastAPI / WebSockets  
  (stdlib `uuid.uuid7()` arrives in 3.13 — a thin `app.uuid7` helper is used until then)
- **Frontend:** React 18 + TypeScript + Vite 8 + TipTap 3 + Tailwind
- **Storage:** Flat HTML + JSON under a configurable `projects_dir` (default `$XDG_DATA_HOME/RubyQuill`)
- **App config:** `$XDG_CONFIG_HOME/RubyQuill/config.toml`
- **Spellcheck:** [`spylls`](https://github.com/zverok/spylls) (bundled `en_US` Hunspell dictionary) + per-project `_spell/project.dic`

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

## API surface

| Method | Path | Purpose |
|--------|------|---------|
| GET/PUT | `/api/config` | Read/update app TOML (`projects_dir`, `lock_stale`, session cookie/TTL, `git_auto_commit`, …) |
| GET | `/api/health` | Liveness |
| GET/POST/PATCH | `/api/session` | App-wide session cookie (`rq_session`) + XDG store / tab + open project |
| GET/POST | `/api/projects` | List / create projects (slug = URL-encoded title) |
| POST | `/api/projects/restore` | Restore `.rquill` (`confirm_overwrite` or `new_title` restore-as) |
| GET | `/api/projects/{slug}/backup` | Download `.rquill` backup |
| PATCH/DELETE | `/api/projects/{slug}` | Rename (slug move) / delete (`confirm=true`) |
| POST | `/api/projects/{slug}/open` | Acquire `.rq.lock` by `tab_id` + load binder tree |
| POST | `/api/projects/{slug}/lock/heartbeat` | Lock heartbeat (`session_id` + `tab_id`) |
| POST | `/api/projects/{slug}/lock/force` | Force-acquire lock for this tab |
| POST | `/api/projects/{slug}/lock/release` | Release lock when this tab holds it |
| GET | `/api/projects/{slug}/scenes/{scene_id}` | Load scene + WAL recovery steps |
| POST | `/api/projects/{slug}/scenes/{scene_id}/wal/steps` | Append ProseMirror steps |
| POST | `/api/projects/{slug}/scenes/{scene_id}/checkpoint` | Atomic HTML checkpoint |
| PATCH | `/api/projects/{slug}/scenes/{scene_id}/meta` | Update scene sidecar metadata |
| PUT | `/api/projects/{slug}/tree/reorder` | Reorder binder children |
| PATCH | `/api/projects/{slug}/tree/folder` | Rename section/chapter folder title |
| GET/POST | `/api/projects/{slug}/lore` | List / create Story Bible cards |
| GET/PATCH/DELETE | `/api/projects/{slug}/lore/{id}` | Get / update / soft-delete card |
| POST | `/api/projects/{slug}/lore/{id}/restore` | Restore card from trash |
| GET | `/api/projects/{slug}/lore/context?scene_id=` | BFS lore context for a scene |
| GET/PATCH | `/api/projects/{slug}/config` | Project config (`custom_styles`, `project_fonts`, …) |
| GET/POST | `/api/projects/{slug}/assets/images` | List / upload images |
| GET | `/api/projects/{slug}/assets/images/{name}` | Serve image |
| GET | `/api/projects/{slug}/fonts` | Core + project font catalog |
| POST | `/api/projects/{slug}/fonts/google` | Download Google Font into `assets/fonts/` |
| GET | `/api/fonts/core` | Bundled core font list |
| GET | `/api/fonts/google/search?q=` | Search Google Fonts catalog |
| POST | `/api/projects/{slug}/spellcheck` | Check words against Hunspell + project/lore dictionary |
| POST | `/api/projects/{slug}/spellcheck/dictionary` | Add word to `_spell/project.dic` |
| WS | `/ws/projects/{slug}` | Heartbeat + WAL + checkpoint streaming |

Publisher: [Gemstone Software](https://gemstone.software) · Site: [rubyquill.org](https://rubyquill.org)
