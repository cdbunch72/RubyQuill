import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  startTransition,
} from "react";
import {
  Panel,
  PanelGroup,
  PanelResizeHandle,
  type ImperativePanelHandle,
} from "react-resizable-panels";
import { PanelRightClose, PanelRightOpen, Save } from "lucide-react";
import { api, connectProjectSocket } from "@/api/client";
import type {
  CustomStyles,
  LockInfo,
  LoreCard,
  LoreCategory,
  LoreContextHit,
  OpenProjectResult,
  ProjectFont,
  SceneDocument,
  SceneMeta,
  TreeNode,
} from "@/api/types";
import { Binder } from "@/components/Binder/Binder";
import { SceneEditor } from "@/components/Editor/SceneEditor";
import { Inspector } from "@/components/Inspector/Inspector";
import { StatusBar } from "@/components/StatusBar/StatusBar";
import { Button } from "@/components/ui/button";
import { computeMetrics, type TextMetrics } from "@/lib/metrics";
import { cn } from "@/lib/utils";

const LAYOUT_KEY = "rq.ide.layout";
const COLLAPSE_KEY = "rq.ide.inspectorCollapsed";

type Props = {
  slug: string;
  title: string;
  openResult: OpenProjectResult;
  onClose: () => void;
  onForceAcquire: () => Promise<void>;
};

function findFirstScene(node: TreeNode): string | null {
  if (node.type === "scene") return node.id;
  for (const child of node.children ?? []) {
    const found = findFirstScene(child);
    if (found) return found;
  }
  return null;
}

function updateSceneTitle(node: TreeNode, sceneId: string, title: string): TreeNode {
  if (node.type === "scene" && node.id === sceneId) {
    return { ...node, title };
  }
  return {
    ...node,
    children: (node.children ?? []).map((c) =>
      updateSceneTitle(c, sceneId, title)
    ),
  };
}

function updateNodeTitle(node: TreeNode, id: string, title: string): TreeNode {
  if (node.id === id) {
    return { ...node, title };
  }
  return {
    ...node,
    children: (node.children ?? []).map((c) => updateNodeTitle(c, id, title)),
  };
}

export function IdeShell({
  slug,
  title,
  openResult,
  onClose,
  onForceAcquire,
}: Props) {
  const [tree, setTree] = useState(openResult.tree.tree);
  const [, setLock] = useState<LockInfo>(openResult.lock);
  const [mode, setMode] = useState(openResult.mode);
  const [callerSessionId] = useState(
    openResult.caller_session_id || openResult.lock.session_id
  );
  const [sceneId, setSceneId] = useState<string | null>(() =>
    findFirstScene(openResult.tree.tree)
  );
  const [scene, setScene] = useState<SceneDocument | null>(null);
  const [html, setHtml] = useState("<p></p>");
  const [metrics, setMetrics] = useState<TextMetrics>({
    words: 0,
    characters: 0,
    pages: 0,
    tokens: 0,
  });
  const [baselineWords, setBaselineWords] = useState(0);
  const [saving, setSaving] = useState(false);
  const [loreCards, setLoreCards] = useState<LoreCard[]>([]);
  const [loreTrashed, setLoreTrashed] = useState<LoreCard[]>([]);
  const [loreRelated, setLoreRelated] = useState<LoreContextHit[]>([]);
  const [selectedLoreId, setSelectedLoreId] = useState<string | null>(null);
  const [customStyles, setCustomStyles] = useState<CustomStyles | undefined>();
  const [projectFonts, setProjectFonts] = useState<ProjectFont[]>([]);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const inspectorRef = useRef<ImperativePanelHandle>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const checkpointIdRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const htmlRef = useRef(html);
  const sceneIdRef = useRef(sceneId);

  const readOnly = mode !== "read_write";

  useEffect(() => {
    htmlRef.current = html;
  }, [html]);
  useEffect(() => {
    sceneIdRef.current = sceneId;
  }, [sceneId]);

  // WebSocket heartbeat + WAL channel
  useEffect(() => {
    const ws = connectProjectSocket(slug, {
      onOpen: () => {
        // Read-only tabs must not hello with the holder session id (that
        // refreshed orphan locks). Only owning sessions resume via hello.
        if (mode !== "read_write") return;
        ws.send(
          JSON.stringify({ type: "hello", session_id: callerSessionId })
        );
      },
      onMessage: (data) => {
        if (String(data.type ?? "") !== "lock_lost") return;
        setMode("read_only");
        const nextLock = data.lock as LockInfo | undefined;
        if (nextLock && typeof nextLock.session_id === "string") {
          setLock(nextLock);
        }
      },
    });
    wsRef.current = ws;
    const hb = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN && mode === "read_write") {
        ws.send(
          JSON.stringify({ type: "heartbeat", session_id: callerSessionId })
        );
      }
    }, 10_000);
    return () => {
      window.clearInterval(hb);
      ws.close();
      wsRef.current = null;
    };
  }, [slug, callerSessionId, mode]);

  const loadScene = useCallback(
    async (id: string) => {
      const doc = await api.getScene(slug, id);
      setScene(doc);
      setHtml(doc.body_html || "<p></p>");
      checkpointIdRef.current = doc.last_checkpoint_id ?? null;
      dirtyRef.current = false;
      const m = computeMetrics(doc.body_html || "");
      setMetrics(m);
      setBaselineWords(m.words);
      // recovery_steps: apply in a later polish; M2 loads HTML ground truth
    },
    [slug]
  );

  useEffect(() => {
    if (!sceneId) return;
    void loadScene(sceneId).catch(console.error);
  }, [sceneId, loadScene]);

  const refreshLore = useCallback(async () => {
    const [active, trash] = await Promise.all([
      api.listLore(slug),
      api.listLore(slug, { trashed: true }),
    ]);
    setLoreCards(active.cards);
    setLoreTrashed(trash.cards);
  }, [slug]);

  const refreshRelated = useCallback(async () => {
    if (!sceneId) {
      setLoreRelated([]);
      return;
    }
    try {
      const ctx = await api.loreContext(slug, sceneId);
      setLoreRelated(ctx.hits);
    } catch {
      setLoreRelated([]);
    }
  }, [slug, sceneId]);

  useEffect(() => {
    void refreshLore().catch(console.error);
  }, [refreshLore]);

  useEffect(() => {
    void api
      .getProjectConfig(slug)
      .then((res) => {
        setCustomStyles(res.project.custom_styles);
        setProjectFonts(res.project.project_fonts || []);
      })
      .catch(console.error);
  }, [slug]);

  useEffect(() => {
    void refreshRelated().catch(console.error);
  }, [refreshRelated]);

  const onCreateLore = useCallback(
    async (category: LoreCategory, name?: string) => {
      if (readOnly) return;
      const res = await api.createLore(slug, {
        category,
        name: name?.trim() || "Untitled",
      });
      await refreshLore();
      setSelectedLoreId(res.card.id);
      await refreshRelated();
    },
    [slug, readOnly, refreshLore, refreshRelated]
  );

  const onSaveLore = useCallback(
    async (cardId: string, patch: Partial<LoreCard>) => {
      if (readOnly) return;
      await api.patchLore(slug, cardId, patch);
      await refreshLore();
      await refreshRelated();
    },
    [slug, readOnly, refreshLore, refreshRelated]
  );

  const onDeleteLore = useCallback(
    async (cardId: string) => {
      if (readOnly) return;
      await api.deleteLore(slug, cardId);
      setSelectedLoreId(null);
      await refreshLore();
      await refreshRelated();
    },
    [slug, readOnly, refreshLore, refreshRelated]
  );

  const onRestoreLore = useCallback(
    async (cardId: string) => {
      if (readOnly) return;
      await api.restoreLore(slug, cardId);
      setSelectedLoreId(cardId);
      await refreshLore();
      await refreshRelated();
    },
    [slug, readOnly, refreshLore, refreshRelated]
  );

  const checkpoint = useCallback(
    async (opts?: { gitCommit?: boolean }) => {
      const id = sceneIdRef.current;
      if (!id || readOnly) return;
      setSaving(true);
      try {
        const result = (await api.checkpoint(slug, id, {
          body_html: htmlRef.current,
          title: scene?.meta.title,
          git_commit: Boolean(opts?.gitCommit),
          summary: opts?.gitCommit ? "manual save" : "auto checkpoint",
        })) as { checkpoint_id?: string };
        if (result.checkpoint_id) {
          checkpointIdRef.current = result.checkpoint_id;
        }
        dirtyRef.current = false;
      } finally {
        setSaving(false);
      }
    },
    [slug, readOnly, scene?.meta.title]
  );

  // 30s auto-checkpoint when dirty
  useEffect(() => {
    const t = window.setInterval(() => {
      if (dirtyRef.current && !readOnly) {
        void checkpoint();
      }
    }, 30_000);
    return () => window.clearInterval(t);
  }, [checkpoint, readOnly]);

  const selectScene = useCallback(
    async (id: string) => {
      if (id === sceneIdRef.current) return;
      if (dirtyRef.current && !readOnly) {
        await checkpoint();
      }
      setSceneId(id);
    },
    [checkpoint, readOnly]
  );

  const onHtmlChange = useCallback((next: string) => {
    dirtyRef.current = true;
    setHtml(next);
    startTransition(() => {
      setMetrics(computeMetrics(next));
    });
  }, []);

  const onSteps = useCallback(
    (steps: unknown[]) => {
      if (readOnly || !sceneIdRef.current) return;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "wal_steps",
            scene_id: sceneIdRef.current,
            steps,
            parent_checkpoint: checkpointIdRef.current,
          })
        );
      } else {
        void api.appendWalSteps(
          slug,
          sceneIdRef.current,
          steps,
          checkpointIdRef.current
        );
      }
    },
    [readOnly, slug]
  );

  const onReorder = useCallback(
    async (folderRelpath: string, order: string[]) => {
      await api.reorder(slug, folderRelpath, order);
      // Optimistically reorder local tree by reloading open tree would be heavier;
      // mutate children order in place.
      setTree((prev) => reorderInTree(prev, order));
    },
    [slug]
  );

  const onRenameNode = useCallback(
    async (
      kind: "section" | "chapter" | "scene",
      id: string,
      folderRelpath: string,
      title: string
    ) => {
      if (readOnly) return;
      if (kind === "scene") {
        const res = await api.patchSceneMeta(slug, id, { title });
        setTree((prev) => updateNodeTitle(prev, id, res.meta.title));
        setScene((prev) =>
          prev && prev.id === id
            ? { ...prev, meta: res.meta, title: res.meta.title }
            : prev
        );
        return;
      }
      const res = await api.renameFolder(slug, folderRelpath, title);
      const nextTitle = String(res.folder.title ?? title);
      setTree((prev) => updateNodeTitle(prev, id, nextTitle));
    },
    [slug, readOnly]
  );

  const onSaveMeta = useCallback(
    async (patch: Partial<SceneMeta>) => {
      if (!sceneId) return;
      const res = await api.patchSceneMeta(slug, sceneId, patch);
      setScene((prev) =>
        prev ? { ...prev, meta: res.meta, title: res.meta.title } : prev
      );
      if (patch.title) {
        setTree((prev) => updateSceneTitle(prev, sceneId, String(patch.title)));
      }
    },
    [slug, sceneId]
  );

  const toggleInspector = useCallback(() => {
    const panel = inspectorRef.current;
    if (!panel) return;
    if (panel.isCollapsed()) {
      panel.expand();
      setInspectorCollapsed(false);
      try {
        localStorage.setItem(COLLAPSE_KEY, "0");
      } catch {
        /* ignore */
      }
    } else {
      panel.collapse();
      setInspectorCollapsed(true);
      try {
        localStorage.setItem(COLLAPSE_KEY, "1");
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        toggleInspector();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleInspector]);

  useEffect(() => {
    const panel = inspectorRef.current;
    if (!panel) return;
    if (inspectorCollapsed && !panel.isCollapsed()) {
      panel.collapse();
    }
  }, [inspectorCollapsed]);

  const sessionDelta = metrics.words - baselineWords;

  const defaultLayout = useMemo(() => {
    try {
      const raw = localStorage.getItem(LAYOUT_KEY);
      if (raw) return JSON.parse(raw) as number[];
    } catch {
      /* ignore */
    }
    return [22, 50, 28];
  }, []);

  return (
    <div className="flex h-screen flex-col bg-ink-100 text-ink-900">
      <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-ink-200 bg-paper px-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="font-display text-lg font-semibold tracking-tight text-ink-900"
          >
            RubyQuill
          </button>
          <span className="truncate text-sm text-ink-500">{title}</span>
        </div>
        <div className="flex items-center gap-2">
          {mode === "read_only" && (
            <Button size="sm" variant="danger" onClick={() => void onForceAcquire()}>
              Force Acquire Lock
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            disabled={readOnly || saving}
            onClick={() => void checkpoint({ gitCommit: true })}
          >
            <Save className="h-3.5 w-3.5" />
            Save
          </Button>
          <Button
            size="icon"
            variant="ghost"
            title={inspectorCollapsed ? "Show inspector" : "Hide inspector"}
            onClick={toggleInspector}
          >
            {inspectorCollapsed ? (
              <PanelRightOpen className="h-4 w-4" />
            ) : (
              <PanelRightClose className="h-4 w-4" />
            )}
          </Button>
        </div>
      </header>

      {mode === "read_only" && (
        <div className="bg-quill-600/10 px-3 py-1.5 text-center text-xs text-quill-600">
          Another session holds the lock. Editing is disabled until you force
          acquire.
        </div>
      )}

      <PanelGroup
        direction="horizontal"
        className="min-h-0 flex-1"
        autoSaveId="rq-ide-panels"
        onLayout={(sizes) => {
          try {
            localStorage.setItem(LAYOUT_KEY, JSON.stringify(sizes));
          } catch {
            /* ignore */
          }
        }}
      >
        <Panel defaultSize={defaultLayout[0] ?? 22} minSize={14} order={1}>
          <Binder
            tree={tree}
            selectedSceneId={sceneId}
            readOnly={readOnly}
            projectSlug={slug}
            onSelectScene={(id) => void selectScene(id)}
            onReorder={onReorder}
            onRenameNode={onRenameNode}
            onSetChapterHeaderImage={async (folderRelpath, headerImage) => {
              if (readOnly) return;
              await api.patchFolder(slug, {
                folder_relpath: folderRelpath,
                header_image: headerImage ?? undefined,
                clear_header_image: headerImage === null,
              });
            }}
          />
        </Panel>
        <PanelResizeHandle className="w-1 bg-ink-200 transition-colors hover:bg-ink-400" />
        <Panel defaultSize={defaultLayout[1] ?? 50} minSize={30} order={2}>
          <div className={cn("h-full", readOnly && "opacity-90")}>
            <SceneEditor
              key={sceneId ?? "none"}
              html={html}
              editable={!readOnly}
              loreCards={loreCards}
              projectSlug={slug}
              customStyles={customStyles}
              projectFonts={projectFonts}
              onStylesChange={(s, f) => {
                setCustomStyles(s);
                setProjectFonts(f);
              }}
              onHtmlChange={onHtmlChange}
              onSteps={onSteps}
              onSave={(opts) => void checkpoint(opts)}
              onLoreCreated={() => {
                void refreshLore().then(() => refreshRelated());
              }}
            />
          </div>
        </Panel>
        <PanelResizeHandle className="w-1 bg-ink-200 transition-colors hover:bg-ink-400" />
        <Panel
          ref={inspectorRef}
          defaultSize={defaultLayout[2] ?? 28}
          minSize={16}
          collapsible
          collapsedSize={0}
          order={3}
          onCollapse={() => {
            setInspectorCollapsed(true);
            try {
              localStorage.setItem(COLLAPSE_KEY, "1");
            } catch {
              /* ignore */
            }
          }}
          onExpand={() => {
            setInspectorCollapsed(false);
            try {
              localStorage.setItem(COLLAPSE_KEY, "0");
            } catch {
              /* ignore */
            }
          }}
        >
          <Inspector
            meta={scene?.meta ?? null}
            readOnly={readOnly}
            onSaveMeta={onSaveMeta}
            loreCards={loreCards}
            loreTrashed={loreTrashed}
            loreRelated={loreRelated}
            selectedLoreId={selectedLoreId}
            onSelectLore={setSelectedLoreId}
            onCreateLore={onCreateLore}
            onSaveLore={onSaveLore}
            onDeleteLore={onDeleteLore}
            onRestoreLore={onRestoreLore}
            onRefreshRelated={() => void refreshRelated()}
          />
        </Panel>
      </PanelGroup>

      <StatusBar
        metrics={metrics}
        sessionDelta={sessionDelta}
        sceneTitle={scene?.title ?? null}
        readOnly={readOnly}
        saving={saving}
      />
    </div>
  );
}

function reorderInTree(root: TreeNode, order: string[]): TreeNode {
  const apply = (node: TreeNode): TreeNode => {
    const kids = node.children ?? [];
    const ids = new Set(kids.map((k) => k.id));
    const isThisLevel =
      order.length === kids.length && order.every((id) => ids.has(id));
    if (isThisLevel) {
      const map = new Map(kids.map((k) => [k.id, k]));
      return {
        ...node,
        children: order.map((id) => map.get(id)!).filter(Boolean),
      };
    }
    return { ...node, children: kids.map(apply) };
  };
  return apply(root);
}
