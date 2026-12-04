import { useEffect, useState } from "react";
import { api } from "@/api/client";
import type { ProjectConfig } from "@/api/types";
import { Button } from "@/components/ui/button";

type Props = {
  active: boolean;
  projectSlug: string;
  config: ProjectConfig;
  onSaved: (config: ProjectConfig) => void;
};

export function GeneralPanel({
  active,
  projectSlug,
  config,
  onSaved,
}: Props) {
  const [author, setAuthor] = useState(config.author || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    setAuthor(config.author || "");
    setError(null);
  }, [active, config]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await api.patchProjectConfig(projectSlug, { author });
      onSaved(res.project);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="flex flex-col gap-3 text-sm">
          <label className="flex flex-col gap-1">
            <span className="text-ink-700">Project title</span>
            <input
              className="rounded border border-ink-200 bg-ink-50 px-2 py-1.5 text-ink-700"
              value={config.title || ""}
              readOnly
              disabled
            />
            <span className="text-xs text-ink-500">
              Use Rename on the Project ribbon to change the title (moves the
              project folder on disk).
            </span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-ink-700">Author</span>
            <input
              className="rounded border border-ink-200 bg-paper px-2 py-1.5"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
            />
          </label>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-ink-200 px-4 py-3">
        <Button
          type="button"
          size="sm"
          disabled={saving}
          onClick={() => void save()}
        >
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
