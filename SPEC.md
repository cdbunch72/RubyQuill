# RubyQuill (`rubyquill.org`) — Master Architecture & Specification
**Publisher:** Gemstone Software (`gemstone.software`)  
**Backup Archive Extension:** `.rquill` (Standard `.zip` archive of project directory)

---

## 1. Core Philosophy & Non-Goals
1. **Pure Structured HTML Ground Truth (No Markdown Editing):** Authors write in a clean WYSIWYG rich-text canvas (TipTap/ProseMirror). Scenes are persisted on disk as clean, human-readable, paragraph-formatted `.html` files. Markdown is **never** the primary editing format (only supported as an input converter for pasted AI text in v2).
2. **Crash-Proof Local Filesystem First:** Zero opaque binary databases. All data lives in flat HTML and JSON files with UUIDv7 identifiers, protected by an append-only Write-Ahead Log (WAL), atomic file renames, session locking, and automated Git commits.
3. **Separation of Story IDE vs. Final Print Typesetter:** RubyQuill is a high-velocity drafting, organization, and worldbuilding IDE. It compiles clean `.docx`, `.odt`, `.html`, and `.epub` outputs (via Pandoc/Jinja-style templating) ready for direct consumption or final print layout in Vellum/Atticus.

---

## 2. System Architecture
* **Frontend (Browser SPA):**
  * **Framework:** React + TypeScript + Vite + Tailwind CSS.
  * **UI Primitives:** `shadcn/ui` (Radix UI) for native-feeling context menus, dialogs, hover cards, and dropdowns; `react-resizable-panels` for the 3-pane IDE layout; `@dnd-kit` or `react-arborist` for the drag-and-drop Binder tree.
  * **Editor Engine:** TipTap (ProseMirror) configured with custom nodes/marks and raw ProseMirror `Step` transaction streaming.
* **Backend (Local Server / Homelab Hostable):**
  * REST API + WebSocket server (Python/FastAPI or Ruby/Sinatra/Roda).
  * Owns all filesystem I/O, atomic saves, `.ndjson` WAL management, Git operations, Hunspell spellcheck dictionary integration, template substitution (Jinja2/Liquid), and Pandoc compilation.

---

## 3. On-Disk Project Directory Structure

### App-wide config (XDG)
* **TOML:** `$XDG_CONFIG_HOME/RubyQuill/config.toml` (fallback `~/.config/RubyQuill/config.toml`).
* Key setting: `projects_dir` (default `$XDG_DATA_HOME/RubyQuill`, fallback `~/.local/share/RubyQuill`).
* Also: `lock_stale_seconds` (default **1800** / 30 minutes), WAL/git intervals.

### Project directories
Projects live flat under `projects_dir`, addressed by a **URL-encoded slug** of the title (`urllib.parse.quote(title, safe="")`), so `"My Novel"` → `My%20Novel` and `"My_Novel"` → `My_Novel` are distinct. API routes use the slug. An internal UUIDv7 `id` is stored in project config for future use.

```text
~/.local/share/RubyQuill/My%20Novel/
├── .git/
├── .rq.lock                        # Active session-cookie lock file
├── rq.project_config.json          # Project settings, compile targets, custom styles
├── _wal/
│   └── 0195f8a2-7c4b-7...ndjson    # Append-only ProseMirror Step WAL per scene
├── _trash/                         # Soft-deleted scenes and lore cards (never hard-unlink)
│   └── _folder.json
├── manuscript/                     # 3-Tier Hierarchy: Section -> Chapter -> Scene
│   ├── _folder.json                # Root ordering of Sections
│   └── 0195f8a1-.../               # Section Folder
│       ├── _folder.json            # Section metadata & ordered array of Chapter UUIDv7s
│       └── 0195f8a2-.../           # Chapter Folder
│           ├── _folder.json        # Chapter metadata (title, number, quote, image) & Scene order
│           ├── 0195f8a3-....html   # Scene HTML file (UUIDv7 named)
│           └── 0195f8a3-....json   # Scene sidecar metadata (status, POV, setting, notes)
├── story_bible/
│   ├── characters/                 # Character cards (<uuid7>.json + optional .html notes)
│   ├── locations/                  # Place/Setting cards (<uuid7>.json)
│   └── lore/                       # Worldbuilding/Item/Magic cards (<uuid7>.json)
├── front_matter/
│   ├── default/                    # Title page, dedication, epigraphs
│   └── variations/                 # Store/format overrides (e.g., print/, ebook/)
├── back_matter/
│   ├── default/                    # Auto-glossaries, acknowledgments, author bio
│   └── variations/                 # Store-specific CTAs (e.g., amazon_kdp/, kobo/, print/)
└── assets/
    └── images/                     # Embedded/linked images with color, greyscale, and b&w variants
```

### Backup / Restore
* **Backup:** zip project dir to `.rquill` (excludes `.rq.lock`).
* **Restore:** require `rq.project_config.json` in the archive. If the target slug exists, return a **409 warning** unless `confirm_overwrite=true` (then delete-and-replace).

### File Format Rules:
1. **UUIDv7 Naming:** Every scene, folder, lore card, and WAL checkpoint uses time-ordered UUIDv7 (`0195...`). Renaming a scene or moving it across chapters never renames the underlying file on disk. Project folders use URL-encoded title slugs (not UUIDs).
2. **Self-Describing Scene HTML Header & Pretty Printing:**
   * Every scene `.html` file starts with an HTML comment header:
     `<!-- rq:scene id="0195f8a3-..." title="The Ambush" meta="0195f8a3-....json" -->`
   * Block elements (`<p>`, `<blockquote>`, `<hr>`, `<aside>`) **must** be serialized one per line on save so `git diff` operates cleanly at the paragraph level.
3. **Per-Folder Metadata (`_folder.json`):**
   ```json
   {
     "id": "0195f8a2-...",
     "type": "chapter",
     "title": "Dragonfall",
     "number_display": "both",
     "header_image": "assets/images/dragon_crest.png",
     "epigraph_quote": "Never trust a quiet sky.",
     "drop_cap": "fancy-font",
     "order": [
       "0195f8a3-...",
       "0195f8a4-..."
     ]
   }
   ```

---

## 4. Crash-Proof Storage, WAL, Git & Locking Pipeline

### A. Session-Cookie Lock File (`.rq.lock`)
* On project open, the backend verifies `.rq.lock`.
* Lock payload: `{"user_id": "local_admin", "session_id": "<uuid7>", "acquired_at": "<iso8601>", "heartbeat_at": "<iso8601>"}`.
* The active browser tab holds the matching `session_id` cookie and sends a heartbeat via WebSocket every 10s.
* Lock is **stale** after `lock_stale_seconds` without heartbeat (default **1800** / 30 minutes — long enough to assume the user walked away).
* If a second tab or browser opens the project with a mismatched `session_id`, it opens in **Read-Only Mode** with an explicit `"Force Acquire Lock"` button.

### B. Real-Time WAL (`onTransaction`) + 30-Second Atomic Checkpoints
1. **Keystroke Streaming (WAL):**
   * On every TipTap `onTransaction` where `transaction.docChanged === true`, serialize ProseMirror steps (`transaction.steps.map(s => s.toJSON())`).
   * Stream steps over WebSocket to append to `_wal/<scene_uuid7>.ndjson`:
     `{"ts": 1743950001, "user_id": "local_admin", "type": "steps", "parent_checkpoint": "0195f8b0-...", "steps": [...]}`
2. **30-Second Checkpoint & Atomic Rename:**
   * Every 30 seconds (if the buffer is dirty) or on scene switch / explicit `Ctrl+S`:
   * Generate a new checkpoint `checkpoint_id = uuid7()`.
   * Write formatted HTML to `manuscript/.../<scene_uuid7>.html.tmp`, flush to disk (`fsync`), and perform an **atomic POSIX rename** to `<scene_uuid7>.html`.
   * Write a checkpoint marker line into `_wal/<scene_uuid7>.ndjson`:
     `{"ts": 1743950030, "user_id": "local_admin", "type": "checkpoint", "checkpoint_id": "0195f8b9-..."}`
3. **Crash Recovery:**
   * When loading a scene, compare the scene file's last `checkpoint_id` against `_wal/<scene_uuid7>.ndjson`. If trailing `"steps"` entries exist after the last checkpoint, replay them via `Step.fromJSON(schema, step)` into the editor state so zero keystrokes (and undo history) are lost.
4. **Git Auto-Commit:**
   * Every 10 minutes of active editing, on manual checkpoint, or on clean project close, execute `git add -A && git commit --author="local_admin <local@rubyquill.org>" -m "Auto-checkpoint: <summary>"`.

---

## 5. Editor Specification (TipTap / ProseMirror)

### Custom Nodes & Marks:
1. **Typography:** Smart quotes (`“”`, `‘’`), em-dashes (`--` -> `—`), and ellipses (`...` -> `…`) enabled via TipTap `Typography` extension.
2. **Scene Markers (Custom Node `<hr data-rq-break="none|minor|major">`):**
   * Visually rendered in editor as a subtle divider (`none`), blank space (`minor`), or centered glyph/ornament (`major`).
3. **Footnotes (Custom Inline Node `<sup data-rq-footnote-id="..." data-rq-content="...">`):**
   * Clicking or hovering opens an inline popover editor for the footnote text. Placement (`end-of-page`, `end-of-scene`, `end-of-chapter`, `end-of-book`) is configured in `rq.project_config.json` for compile time.
4. **Inline Annotations / Comments (Custom Mark `<mark data-rq-comment="...">`):**
   * Author notes highlighted in the editor and stripped automatically during manuscript compilation.
5. **Template / Variable Substitution Pills (`{{ ... }}`):**
   * Supports Jinja2/Liquid syntax (e.g., `{{ char.vaelen.title }}`, `{{ glossary.characters }}`) rendered either as raw syntax or live-resolved chips.
6. **Custom Context Menu & Spellcheck:**
   * Disable default browser context menu (`e.preventDefault()`).
   * Use backend Hunspell checker merged with an **auto-populated project dictionary** containing all Character, Location, and Lore names/aliases.
   * Right-click menu provides: Spellcheck suggestions, *"Add to Dictionary"*, *"Create Lore Card from Selection"*, Cut/Copy/Paste, and Insert Footnote/Comment/Scene Break.

### Live Status Bar Metrics:
Single-pass background counter stripping HTML tags, comments, and annotations, unescaping entities, and treating em-dashes (`—`) as word boundaries:
* **Whitespace Words:** Scene count, Chapter count, Total count, Session delta.
* **Publishing Page Estimate:** `(Total Characters including spaces / 6) / 250`.
* **Token Estimate (AI Context Prep):** `~Characters / 4` cached per scene and lore card.

---

## 6. Story Bible, Lorebook & Auto-Glossaries (Pern-Style)

### A. Card Schema (`story_bible/{characters|locations|lore}/<uuid7>.json`)
```json
{
  "id": "0195f8c0-...",
  "category": "character",
  "slug": "vaelen",
  "name": "Lord Vaelen of Highreach",
  "aliases": ["Vaelen", "The Silver Hawk", "Vae"],
  "role": "Protagonist",
  "include_in_glossary": true,
  "glossary_blurb": "Master of Highreach Hold and rider of bronze Orth.",
  "attributes": {
    "age": "34",
    "affiliation": "Highreach Hold"
  },
  "relationships": [
    {"target_id": "0195f8c1-...", "relation": "Sworn enemy of"}
  ],
  "description": "<p>Tall, scarred across the left jawline...</p>",
  "backstory": "<p>Born during the Third Pass...</p>",
  "timeline_overrides": [
    {
      "valid_from_scene_id": "0195f8a9-...",
      "glossary_blurb": "Exiled former Lord of Highreach."
    }
  ],
  "token_count": 312
}
```

### B. Editor Integration & Indirect Graph Traversal
1. **Live Highlighting & Hover Tooltips:**
   * A TipTap decoration plugin matches whole-word occurrences (including possessives like `Vaelen's`) of any Lore Card `name` or `aliases` in the active scene.
   * Hovering displays a `shadcn/ui` `HoverCard` showing the character/place summary.
2. **Directed Graph & Indirect Reference Limits:**
   * Lore cards form a directed graph (Card A mentions or links to Card B).
   * A Breadth-First Search (BFS) resolver calculates active context for any scene up to a configurable `max_depth` (e.g., Depth 0 = directly mentioned in scene; Depth 1 = referenced by a Depth 0 card; Depth 2 = referenced by Depth 1) capped by `max_token_budget`.
3. **Auto-Generated Glossaries:**
   * At compile time, `{{ glossary.characters }}` and `{{ glossary.locations }}` automatically generate alphabetized Pern-style backmatter (or interactive tooltip/link tables for HTML/EPUB) from all cards where `include_in_glossary == true`.

---

## 7. Compiler & Export Pipeline
1. **Project Backup (`.rquill`):**
   * Packages the project directory (excluding `.rq.lock`) into a timestamped `.rquill` zip download. Restore unpacks the archive back into `projects_dir` (with confirmed overwrite when replacing).
2. **Manuscript Compilation:**
   * Traverses `front_matter/{variation}` -> `manuscript/` (following `_folder.json` order arrays) -> `back_matter/{variation}`.
   * Resolves Jinja2/Liquid template substitutions and injects auto-generated glossaries.
   * Strips inline author comments (`<mark data-rq-comment>`).
   * Transforms scene breaks, chapter headers (title/number/image/quote), drop-caps, footnote positions, and image variants (`color`, `greyscale`, `bw`).
   * Outputs clean combined HTML and shells out to **Pandoc** to generate `.docx` (ready for Vellum/Atticus import), `.odt`, or `.epub`.

---

## 8. Future Hooks (Built into v0.1 Stubs)
* **v0.5 / v1.5 User Authentication:** All API/WebSocket routes inject `get_current_user()` (returning `{"id": "local_admin", "role": "owner"}` in v0.1). All filesystem paths and WAL entries already include `user_id`.
* **v2.0 AI Assistant Integration:**
  * Unified LLM client supporting OpenAI, Gemini, Anthropic Claude, and local Ollama/OpenRouter endpoints.
  * Context builder toggle: Full Story Bible vs. Keyword-Triggered BFS Lorebook Graph (using `max_depth` and `token_count`).
  * Advanced parameter tuning drawer (`temperature`, `top_p`, `min_p`, `frequency_penalty`, `presence_penalty`, custom system prompts).
  * Complete Markdown-to-HTML sanitization pipeline (`cmark-gfm` / `markdown-it`) to cleanly convert erratic LLM Markdown output into TipTap HTML nodes before insertion.

---

## 9. Implementation Milestones for Cursor
* **Milestone 1:** Project scaffolding, filesystem engine, UUIDv7 generator, `_folder.json` tree loader, `.rq.lock` session lock, and atomic checkpoint + `.ndjson` WAL saver + Git auto-commit.
* **Milestone 2:** 3-Pane React UI (`Binder` | `TipTap Editor` | collapsible `Story Bible Inspector`), default editor width ~50% of horizontal space (grows when inspector collapses), drag-and-drop binder reordering, live word/page/token counters, and custom nodes (Scene Breaks, Footnotes, Inline Comments).
* **Milestone 3:** Story Bible CRUD (Characters, Locations, Lore), TipTap keyword highlighting + HoverCards, BFS indirect reference graph calculator, and Hunspell backend spellcheck with custom project dictionary.
* **Milestone 4:** Jinja2/Liquid template pass, auto-glossary generator, front/backmatter variation selector, Pandoc `.docx`/`.odt`/`.epub` compiler, and polished `.rquill` backup/restore UX.
