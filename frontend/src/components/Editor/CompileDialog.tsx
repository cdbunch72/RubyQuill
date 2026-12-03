import { useCallback, useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { api } from "@/api/client";
import type { CompileJob } from "@/api/types";
import { Button } from "@/components/ui/button";
import { saveCompileBlob } from "@/lib/downloadCompile";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectSlug: string;
  exportTemplatesPath?: string;
};

export function CompileDialog({
  open,
  onOpenChange,
  projectSlug,
  exportTemplatesPath,
}: Props) {
  const [job, setJob] = useState<CompileJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPoll = useCallback(() => {
    if (pollRef.current != null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      stopPoll();
      setJob(null);
      setError(null);
      setBusy(false);
    }
  }, [open, stopPoll]);

  useEffect(() => () => stopPoll(), [stopPoll]);

  const poll = useCallback(
    (jobId: string) => {
      stopPoll();
      pollRef.current = window.setInterval(() => {
        void api
          .getCompileJob(projectSlug, jobId)
          .then((res) => {
            setJob(res.job);
            if (res.job.status === "done" || res.job.status === "error") {
              stopPoll();
              setBusy(false);
              if (res.job.status === "error") {
                setError(res.job.error || res.job.message || "Compile failed");
              }
            }
          })
          .catch((e) => {
            stopPoll();
            setBusy(false);
            setError(e instanceof Error ? e.message : String(e));
          });
      }, 400);
    },
    [projectSlug, stopPoll]
  );

  const start = async () => {
    setBusy(true);
    setError(null);
    setJob(null);
    try {
      const res = await api.startCompile(projectSlug, {
        targets: ["html"],
        profile: "book",
      });
      setJob(res.job);
      poll(res.job_id);
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const download = async () => {
    if (!job || job.status !== "done") return;
    try {
      const { blob, filename } = await api.downloadCompile(
        projectSlug,
        job.id
      );
      await saveCompileBlob(filename, blob);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink-900/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(28rem,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-ink-200 bg-paper p-4 shadow-lg">
          <Dialog.Title className="font-display text-lg text-ink-900">
            Compile
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-ink-600">
            Build a website-ready HTML zip (book profile). DOCX/EPUB coming
            later.
          </Dialog.Description>

          <div className="mt-4 space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked readOnly />
              <span>HTML site zip</span>
            </label>
            <label className="flex items-center gap-2 text-ink-400">
              <input type="checkbox" disabled />
              <span>DOCX (soon)</span>
            </label>
            <label className="flex items-center gap-2 text-ink-400">
              <input type="checkbox" disabled />
              <span>EPUB (soon)</span>
            </label>
          </div>

          {exportTemplatesPath && (
            <p className="mt-3 text-xs text-ink-500">
              Editable templates:{" "}
              <code className="text-[11px]">{exportTemplatesPath}</code>
            </p>
          )}

          {job && (
            <div className="mt-4 rounded border border-ink-200 bg-ink-50 px-3 py-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="capitalize text-ink-800">{job.status}</span>
                <span className="text-ink-600">{job.percent ?? 0}%</span>
              </div>
              <p className="mt-1 text-xs text-ink-600">{job.message}</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded bg-ink-200">
                <div
                  className="h-full bg-ink-700 transition-[width]"
                  style={{ width: `${Math.min(100, job.percent ?? 0)}%` }}
                />
              </div>
            </div>
          )}

          {error && <p className="mt-3 text-sm text-red-700">{error}</p>}

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="sm">
                Close
              </Button>
            </Dialog.Close>
            {job?.status === "done" && (
              <Button type="button" size="sm" onClick={() => void download()}>
                Download zip
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void start()}
            >
              {busy ? "Compiling…" : "Compile HTML"}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
