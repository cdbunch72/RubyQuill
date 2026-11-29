import { useCallback, useState } from "react";
import { api } from "@/api/client";
import type { OpenProjectResult } from "@/api/types";
import { IdeShell } from "@/components/IdeShell";
import { ProjectHome } from "@/components/ProjectHome";

type Session = {
  slug: string;
  title: string;
  result: OpenProjectResult;
};

export default function App() {
  const [session, setSession] = useState<Session | null>(null);

  const forceAcquire = useCallback(async () => {
    if (!session) return;
    // Take over with the caller's distinct session id (never the holder's).
    const forced = await api.forceLock(
      session.slug,
      session.result.caller_session_id
    );
    const result = await api.openProject(
      session.slug,
      forced.lock.session_id
    );
    setSession({ ...session, result });
  }, [session]);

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
        session.result.caller_session_id +
        ":" +
        session.result.mode
      }
      slug={session.slug}
      title={session.title}
      openResult={session.result}
      onClose={() => setSession(null)}
      onForceAcquire={forceAcquire}
    />
  );
}
