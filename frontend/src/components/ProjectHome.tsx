import { useEffect, useState } from "react";
import { api } from "@/api/client";
import type { OpenProjectResult, ProjectSummary } from "@/api/types";
import { Button } from "@/components/ui/button";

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
      const result = await api.openProject(slug);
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
      const { project } = await api.createProject(title.trim() || "Untitled Manuscript");
      const result = await api.openProject(project.slug);
      onOpened({ slug: project.slug, title: project.title, result });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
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
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-500">
            Projects
          </h2>
          {projects.length === 0 ? (
            <p className="text-sm text-ink-500">No projects yet.</p>
          ) : (
            <ul className="divide-y divide-ink-100">
              {projects.map((p) => (
                <li key={p.slug} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink-900">{p.title}</p>
                    <p className="truncate text-xs text-ink-500">{p.slug}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void open(p.slug, p.title)}
                  >
                    Open
                  </Button>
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
