import type { TextMetrics } from "@/lib/metrics";

type Props = {
  metrics: TextMetrics;
  sessionDelta: number;
  sceneTitle: string | null;
  readOnly: boolean;
  saving: boolean;
};

export function StatusBar({
  metrics,
  sessionDelta,
  sceneTitle,
  readOnly,
  saving,
}: Props) {
  return (
    <footer className="flex h-8 shrink-0 items-center justify-between gap-4 border-t border-ink-200 bg-ink-50 px-3 font-sans text-[11px] text-ink-500">
      <div className="flex min-w-0 items-center gap-3 truncate">
        <span className="truncate font-medium text-ink-700">
          {sceneTitle ?? "No scene"}
        </span>
        {readOnly && (
          <span className="rounded bg-quill-600/10 px-1.5 py-0.5 text-quill-600">
            Read-only
          </span>
        )}
        {saving && <span>Saving…</span>}
      </div>
      <div className="flex shrink-0 items-center gap-3 tabular-nums">
        <span>{metrics.words} words</span>
        <span>
          Δ {sessionDelta >= 0 ? "+" : ""}
          {sessionDelta}
        </span>
        <span>~{metrics.pages.toFixed(1)} pages</span>
        <span>~{metrics.tokens} tokens</span>
      </div>
    </footer>
  );
}
