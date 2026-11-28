import { useEffect, useState } from "react";
import type { SceneMeta } from "@/api/types";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

type Props = {
  meta: SceneMeta | null;
  readOnly: boolean;
  onSaveMeta: (patch: Partial<SceneMeta>) => Promise<void>;
};

export function Inspector({ meta, readOnly, onSaveMeta }: Props) {
  const [tab, setTab] = useState<"scene" | "bible">("scene");
  const [draft, setDraft] = useState<Partial<SceneMeta>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!meta) {
      setDraft({});
      return;
    }
    setDraft({
      title: meta.title,
      status: meta.status,
      pov: meta.pov ?? "",
      setting: meta.setting ?? "",
      notes: meta.notes ?? "",
    });
  }, [meta]);

  const save = async () => {
    if (!meta || readOnly) return;
    setSaving(true);
    try {
      await onSaveMeta({
        title: String(draft.title ?? meta.title),
        status: String(draft.status ?? meta.status),
        pov: (draft.pov as string) || null,
        setting: (draft.setting as string) || null,
        notes: String(draft.notes ?? ""),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-ink-50">
      <div className="flex gap-1 border-b border-ink-200 px-2 py-2">
        {(
          [
            ["scene", "Scene"],
            ["bible", "Story Bible"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              "rounded-md px-2.5 py-1 text-xs font-medium",
              tab === id
                ? "bg-ink-800 text-paper"
                : "text-ink-600 hover:bg-ink-100"
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <ScrollArea className="flex-1">
        {tab === "scene" ? (
          <div className="space-y-3 p-3">
            {!meta ? (
              <p className="text-sm text-ink-500">Select a scene.</p>
            ) : (
              <>
                <Field
                  label="Title"
                  value={String(draft.title ?? "")}
                  disabled={readOnly}
                  onChange={(v) => setDraft((d) => ({ ...d, title: v }))}
                />
                <Field
                  label="Status"
                  value={String(draft.status ?? "")}
                  disabled={readOnly}
                  onChange={(v) => setDraft((d) => ({ ...d, status: v }))}
                />
                <Field
                  label="POV"
                  value={String(draft.pov ?? "")}
                  disabled={readOnly}
                  onChange={(v) => setDraft((d) => ({ ...d, pov: v }))}
                />
                <Field
                  label="Setting"
                  value={String(draft.setting ?? "")}
                  disabled={readOnly}
                  onChange={(v) => setDraft((d) => ({ ...d, setting: v }))}
                />
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-ink-500">Notes</span>
                  <textarea
                    className="min-h-[6rem] w-full rounded-md border border-ink-200 bg-paper px-2 py-1.5 text-sm text-ink-900 outline-none focus:ring-2 focus:ring-ink-300"
                    value={String(draft.notes ?? "")}
                    disabled={readOnly}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, notes: e.target.value }))
                    }
                  />
                </label>
                <Button
                  size="sm"
                  disabled={readOnly || saving}
                  onClick={() => void save()}
                >
                  {saving ? "Saving…" : "Save metadata"}
                </Button>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3 p-3">
            <p className="font-display text-lg text-ink-900">Story Bible</p>
            <p className="text-sm text-ink-500">
              Characters, locations, and lore cards arrive in Milestone 3.
            </p>
            <Button size="sm" variant="secondary" disabled>
              Add card
            </Button>
          </div>
        )}
      </ScrollArea>
    </div>
  );
}

function Field({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-ink-500">{label}</span>
      <input
        className="w-full rounded-md border border-ink-200 bg-paper px-2 py-1.5 text-sm text-ink-900 outline-none focus:ring-2 focus:ring-ink-300 disabled:opacity-60"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
