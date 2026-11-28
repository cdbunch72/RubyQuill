import { useEffect, useState } from "react";

type Health = { status: string; version: string };

/**
 * Milestone 1 shell — full Binder/Editor/Inspector lands in Milestone 2.
 */
export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(setHealth)
      .catch((err: Error) => setError(err.message));
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-ink-50 via-[#efe8dc] to-[#ddd2c0] text-ink-900">
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
        <p className="font-display text-5xl font-bold tracking-tight text-ink-900 md:text-6xl">
          RubyQuill
        </p>
        <p className="mt-4 max-w-xl text-lg text-ink-800/80">
          Local filesystem-first story IDE. Milestone 1 backend is online —
          the three-pane editor arrives in Milestone 2.
        </p>
        <div className="mt-8 font-sans text-sm">
          {error && (
            <p className="text-quill-600">
              Backend unreachable ({error}). Start with{" "}
              <code className="rounded bg-ink-100 px-1">
                uvicorn app.main:app --reload
              </code>{" "}
              from <code className="rounded bg-ink-100 px-1">backend/</code>.
            </p>
          )}
          {health && (
            <p className="text-ink-800">
              API <span className="font-medium text-quill-600">{health.status}</span>{" "}
              · v{health.version}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
