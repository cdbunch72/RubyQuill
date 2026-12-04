import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { api } from "@/api/client";
import type { ProjectConfig } from "@/api/types";
import { Button } from "@/components/ui/button";
import { AssetPicker } from "./AssetPicker";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectSlug: string;
  config: ProjectConfig;
  onSaved: (config: ProjectConfig) => void;
};

export function ProjectExportDialog({
  open,
  onOpenChange,
  projectSlug,
  config,
  onSaved,
}: Props) {
  const [bookTitle, setBookTitle] = useState(
    String(config.book_title || "")
  );
  const [author, setAuthor] = useState(config.author || "");
  const [contentNote, setContentNote] = useState(
    String(config.content_note || "")
  );
  const [copyright, setCopyright] = useState(String(config.copyright || ""));
  const [imprintName, setImprintName] = useState(
    String(config.imprint_name || "")
  );
  const [imprintLogo, setImprintLogo] = useState<string | null>(
    (config.imprint_logo as string | null | undefined) ?? null
  );
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setBookTitle(String(config.book_title || ""));
    setAuthor(config.author || "");
    setContentNote(String(config.content_note || ""));
    setCopyright(String(config.copyright || ""));
    setImprintName(String(config.imprint_name || ""));
    setImprintLogo((config.imprint_logo as string | null | undefined) ?? null);
    setError(null);
  }, [open, config]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await api.patchProjectConfig(projectSlug, {
        book_title: bookTitle,
        author,
        content_note: contentNote,
        copyright,
        imprint_name: imprintName,
        imprint_logo: imprintLogo,
      });
      onSaved(res.project);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-ink-900/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(28rem,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-ink-200 bg-paper p-4 shadow-lg">
            <Dialog.Title className="font-display text-lg text-ink-900">
              Project / Export
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-ink-600">
              Fields used on the HTML title page and colophon.
            </Dialog.Description>
            <div className="mt-4 flex flex-col gap-3 text-sm">
              <label className="flex flex-col gap-1">
                <span className="text-ink-700">Book title</span>
                <input
                  className="rounded border border-ink-200 bg-paper px-2 py-1.5"
                  value={bookTitle}
                  placeholder={config.title || "Project title"}
                  onChange={(e) => setBookTitle(e.target.value)}
                />
                <span className="text-xs text-ink-500">
                  Leave blank to use the project title ({config.title}).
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
              <label className="flex flex-col gap-1">
                <span className="text-ink-700">Content note</span>
                <textarea
                  className="min-h-[4rem] rounded border border-ink-200 bg-paper px-2 py-1.5"
                  value={contentNote}
                  onChange={(e) => setContentNote(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-ink-700">Copyright holder</span>
                <input
                  className="rounded border border-ink-200 bg-paper px-2 py-1.5"
                  value={copyright}
                  placeholder="Name or entity"
                  onChange={(e) => setCopyright(e.target.value)}
                />
                <span className="text-xs text-ink-500">
                  Template renders © {"{year}"} {"{holder}"}.
                </span>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-ink-700">Imprint name</span>
                <input
                  className="rounded border border-ink-200 bg-paper px-2 py-1.5"
                  value={imprintName}
                  onChange={(e) => setImprintName(e.target.value)}
                />
              </label>
              <div className="flex flex-col gap-1">
                <span className="text-ink-700">Imprint logo</span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPickerOpen(true)}
                  >
                    Choose…
                  </Button>
                  {imprintLogo ? (
                    <>
                      <span className="truncate text-xs text-ink-600">
                        {imprintLogo}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setImprintLogo(null)}
                      >
                        Clear
                      </Button>
                    </>
                  ) : (
                    <span className="text-xs text-ink-500">None</span>
                  )}
                </div>
              </div>
              {error && <p className="text-sm text-red-700">{error}</p>}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Dialog.Close asChild>
                <Button type="button" variant="ghost" size="sm">
                  Cancel
                </Button>
              </Dialog.Close>
              <Button
                type="button"
                size="sm"
                disabled={saving}
                onClick={() => void save()}
              >
                {saving ? "Saving…" : "Save"}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <AssetPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        projectSlug={projectSlug}
        onSelect={(img) => {
          setImprintLogo(img.path);
          setPickerOpen(false);
        }}
      />
    </>
  );
}
