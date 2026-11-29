import { useCallback, useEffect, useState } from "react";
import { api } from "@/api/client";
import type { OpenProjectResult } from "@/api/types";
import { IdeShell } from "@/components/IdeShell";
import { ProjectHome } from "@/components/ProjectHome";
import { ensureAppSession, getTabId } from "@/lib/session";

type Session = {
  slug: string;
  title: string;
  result: OpenProjectResult;
};

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    void ensureAppSession()
      .then(() => {
        getTabId();
        setBooting(false);
      })
      .catch((e: Error) => {
        setBootError(e.message);
        setBooting(false);
      });
  }, []);

  const forceAcquire = useCallback(async () => {
    if (!session) return;
    const tabId = getTabId();
    const forced = await api.forceLock(
      session.slug,
      session.result.caller_session_id,
      tabId
    );
    try {
      const bc = new BroadcastChannel("rq-lock");
      bc.postMessage({
        type: "lock_stolen",
        slug: session.slug,
        tab_id: forced.lock.tab_id || tabId,
      });
      bc.close();
    } catch {
      /* ignore */
    }
    const result = await api.openProject(
      session.slug,
      forced.lock.session_id,
      forced.lock.tab_id || tabId
    );
    setSession({ ...session, result });
  }, [session]);

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-100 text-sm text-ink-500">
        Starting session…
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-100 px-6">
        <p className="rounded-md bg-quill-600/10 px-3 py-2 text-sm text-quill-600">
          {bootError}
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <ProjectHome
        onOpened={({ slug, title, result }) =>
          setSession({ slug, title, result })
        }
      />
    );
  }

  return (
    <IdeShell
      key={
        session.slug +
        ":" +
        session.result.caller_tab_id +
        ":" +
        session.result.mode
      }
      slug={session.slug}
      title={session.title}
      openResult={session.result}
      onClose={() => setSession(null)}
      onForceAcquire={forceAcquire}
      onProjectMeta={({ slug, title }) =>
        setSession((prev) => (prev ? { ...prev, slug, title } : prev))
      }
    />
  );
}
