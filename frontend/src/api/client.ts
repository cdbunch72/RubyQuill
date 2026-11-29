import type {
  OpenProjectResult,
  ProjectConfig,
  ProjectSummary,
  SceneDocument,
  SceneMeta,
} from "./types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail =
        typeof body.detail === "string"
          ? body.detail
          : JSON.stringify(body.detail ?? body);
    } catch {
      /* ignore */
    }
    throw new Error(detail || `HTTP ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export function encodeSlug(slug: string): string {
  // Slug is already percent-encoded on disk; encodeURIComponent would double-encode %.
  // Path segments with % are fine if we leave them; for fetch we use as-is in path.
  return slug
    .split("/")
    .map((part) => encodeURIComponent(decodeURIComponent(part)))
    .join("/");
}

export const api = {
  listProjects: () =>
    request<{ user_id: string; projects: ProjectSummary[] }>("/api/projects"),

  createProject: (title: string) =>
    request<{ project: ProjectConfig }>("/api/projects", {
      method: "POST",
      body: JSON.stringify({ title }),
    }),

  openProject: (slug: string, sessionId?: string) =>
    request<OpenProjectResult>(`/api/projects/${encodeSlug(slug)}/open`, {
      method: "POST",
      body: JSON.stringify({ session_id: sessionId ?? null }),
    }),

  forceLock: (slug: string, sessionId?: string) =>
    request<{ lock: { session_id: string } }>(
      `/api/projects/${encodeSlug(slug)}/lock/force`,
      {
        method: "POST",
        body: JSON.stringify({ session_id: sessionId ?? null }),
      }
    ),

  heartbeat: (slug: string, sessionId: string) =>
    request(`/api/projects/${encodeSlug(slug)}/lock/heartbeat`, {
      method: "POST",
      body: JSON.stringify({ session_id: sessionId }),
    }),

  getScene: (slug: string, sceneId: string) =>
    request<SceneDocument>(
      `/api/projects/${encodeSlug(slug)}/scenes/${sceneId}`
    ),

  checkpoint: (
    slug: string,
    sceneId: string,
    body: {
      body_html: string;
      title?: string;
      git_commit?: boolean;
      summary?: string;
    }
  ) =>
    request(`/api/projects/${encodeSlug(slug)}/scenes/${sceneId}/checkpoint`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  appendWalSteps: (
    slug: string,
    sceneId: string,
    steps: unknown[],
    parentCheckpoint?: string | null
  ) =>
    request(`/api/projects/${encodeSlug(slug)}/scenes/${sceneId}/wal/steps`, {
      method: "POST",
      body: JSON.stringify({
        steps,
        parent_checkpoint: parentCheckpoint ?? null,
      }),
    }),

  reorder: (slug: string, folderRelpath: string, order: string[]) =>
    request(`/api/projects/${encodeSlug(slug)}/tree/reorder`, {
      method: "PUT",
      body: JSON.stringify({ folder_relpath: folderRelpath, order }),
    }),

  renameFolder: (slug: string, folderRelpath: string, title: string) =>
    request<{ folder: Record<string, unknown> }>(
      `/api/projects/${encodeSlug(slug)}/tree/folder`,
      {
        method: "PATCH",
        body: JSON.stringify({ folder_relpath: folderRelpath, title }),
      }
    ),

  patchSceneMeta: (
    slug: string,
    sceneId: string,
    meta: Partial<SceneMeta>
  ) =>
    request<{ meta: SceneMeta }>(
      `/api/projects/${encodeSlug(slug)}/scenes/${sceneId}/meta`,
      {
        method: "PATCH",
        body: JSON.stringify(meta),
      }
    ),
};

export type WsHandlers = {
  onOpen?: () => void;
  onMessage?: (data: Record<string, unknown>) => void;
  onClose?: () => void;
  onError?: (ev: Event) => void;
};

export function connectProjectSocket(
  slug: string,
  handlers: WsHandlers = {}
): WebSocket {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const url = `${proto}://${window.location.host}/ws/projects/${encodeSlug(slug)}`;
  const ws = new WebSocket(url);
  ws.onopen = () => handlers.onOpen?.();
  ws.onclose = () => handlers.onClose?.();
  ws.onerror = (ev) => handlers.onError?.(ev);
  ws.onmessage = (ev) => {
    try {
      handlers.onMessage?.(JSON.parse(ev.data as string));
    } catch {
      /* ignore */
    }
  };
  return ws;
}
