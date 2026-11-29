import { useEffect, useRef, useState } from "react";
import { api } from "@/api/client";
import type { OpenProjectResult, ProjectSummary } from "@/api/types";
import { Button } from "@/components/ui/button";
import { getTabId, patchAppSession } from "@/lib/session";

type Props = {
  onOpened: (args: {
    slug: string;
    title: string;
    result: OpenProjectResult;
  }) => void;
};

export function ProjectHome({ onOpened }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [title, setTitle] = useState("Untitled Manuscript");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    const res = await api.listProjects();
    setProjects(res.projects);
  };

  useEffect(() => {
    void refresh().catch((e: Error) => setError(e.message));
  }, []);

  const open = async (slug: string, projectTitle: string) => {
    setBusy(true);
    setError(null);
    try {
      const tabId = getTabId();
      const result = await api.openProject(slug, undefined, tabId);
      await patchAppSession({ open_project_slug: slug, active_tab_id: tabId });
      onOpened({ slug, title: projectTitle, result });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { project } = await api.createProject(
        title.trim() || "Untitled Manuscript"
      );
      const tabId = getTabId();
      const result = await api.openProject(project.slug, undefined, tabId);
      await patchAppSession({
        open_project_slug: project.slug,
        active_tab_id: tabId,
      });
      onOpened({ slug: project.slug, title: project.title, result });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const rename = async (slug: string, currentTitle: string) => {
    const next = window.prompt("Rename project", currentTitle);
    if (!next || !next.trim() || next.trim() === currentTitle) return;
    setBusy(true);
    setError(null);
    try {
      await api.renameProject(slug, next.trim(), getTabId());
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (slug: string, projectTitle: string) => {
    if (
      !window.confirm(
        `Permanently delete “${projectTitle}”? This cannot be undone.`
      )
    ) {
      return;
    }
    if (window.confirm("Download a backup first?")) {
      try {
        const blob = await api.backupProject(slug);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${slug}.rquill`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      await api.deleteProject(slug, getTabId());
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const onRestoreFile = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const asNew = window.confirm(
        "Restore as a new project? OK = new title, Cancel = overwrite existing if present."
      );
      let newTitle: string | undefined;
      if (asNew) {
        const t = window.prompt("Title for restored project");
        if (!t?.trim()) {
          setBusy(false);
          return;
        }
        newTitle = t.trim();
      }
      const result = await api.restoreProject(file, {
        confirmOverwrite: !asNew,
        newTitle,
      });
      await refresh();
      if (
        window.confirm(
          `Restored “${result.title}”. Open it now?`
        )
      ) {
        await open(result.slug, result.title);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("confirm_overwrite") || msg.includes("already exists")) {
        if (
          window.confirm(
            "Project already exists. Overwrite with this backup?"
          )
        ) {
          try {
            const result = await api.restoreProject(file, {
              confirmOverwrite: true,
            });
            await refresh();
            if (window.confirm(`Restored “${result.title}”. Open it now?`)) {
              await open(result.slug, result.title);
            }
            return;
          } catch (e2) {
            setError(e2 instanceof Error ? e2.message : String(e2));
            return;
          }
        }
      }
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-100 px-6 py-12">
      <div className="w-full max-w-lg space-y-8">
        <div>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-ink-900">
            RubyQuill
          </h1>
          <p className="mt-2 text-sm text-ink-500">
            Open a manuscript or start a new one.
          </p>
        </div>

        <section className="space-y-3 rounded-lg border border-ink-200 bg-paper p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-500">
              Projects
            </h2>
            <div className="flex gap-1">
              <input
                ref={restoreInputRef}
                type="file"
                accept=".rquill,application/zip"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void onRestoreFile(f);
                }}
              />
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => restoreInputRef.current?.click()}
              >
                Restore…
              </Button>
            </div>
          </div>
          {projects.length === 0 ? (
            <p className="text-sm text-ink-500">No projects yet.</p>
          ) : (
            <ul className="divide-y divide-ink-100">
              {projects.map((p) => (
                <li
                  key={p.slug}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink-900">
                      {p.title}
                    </p>
                    <p className="truncate text-xs text-ink-500">{p.slug}</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void rename(p.slug, p.title)}
                    >
                      Rename
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void remove(p.slug, p.title)}
                    >
                      Delete
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void open(p.slug, p.title)}
                    >
                      Open
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3 rounded-lg border border-ink-200 bg-paper p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-500">
            New project
          </h2>
          <input
            className="w-full rounded-md border border-ink-200 bg-paper px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ink-300"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Manuscript title"
          />
          <Button disabled={busy} onClick={() => void create()}>
            Create & open
          </Button>
        </section>

        {error && (
          <p className="rounded-md bg-quill-600/10 px-3 py-2 text-sm text-quill-600">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
