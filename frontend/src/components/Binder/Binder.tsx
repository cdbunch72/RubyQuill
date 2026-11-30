import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import * as ContextMenu from "@radix-ui/react-context-menu";
import {
  BookMarked,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  Globe2,
  Library,
  Plus,
  Trash2,
  UserRound,
} from "lucide-react";
import type { LoreCard, LoreCategory, TrashItem, TreeNode } from "@/api/types";
import { AssetPicker } from "@/components/Editor/AssetPicker";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

type NodeKind = "section" | "chapter" | "scene";

/** Tint Lucide icons; on selected rows inherit paper color instead. */
function tintIcon(tint: string, selected?: boolean) {
  return cn("h-3.5 w-3.5 shrink-0", !selected && tint);
}

const LORE_CATEGORY_ICONS: Record<
  LoreCategory,
  { Icon: typeof UserRound; tint: string }
> = {
  character: { Icon: UserRound, tint: "rq-tint-rose" },
  location: { Icon: Building2, tint: "rq-tint-sky" },
  lore: { Icon: Globe2, tint: "rq-tint-violet" },
};

export type CreateNodeRequest = {
  kind: NodeKind;
  parentRelpath: string;
  afterId: string | null;
};

export type CreateNodeResult = {
  node: TreeNode;
  parentOrder: string[];
};

export type MoveNodeRequest = {
  kind: NodeKind;
  id: string;
  fromParentRelpath: string;
  toParentRelpath: string;
  afterId: string | null;
};

export type DeleteNodeRequest =
  | { kind: "scene"; id: string }
  | { kind: "chapter"; id: string; sectionId: string }
  | { kind: "section"; id: string }
  | { kind: "lore"; id: string };

type BinderSelection =
  | {
      kind: NodeKind;
      id: string;
      parentRelpath: string;
      renameRelpath: string;
      sectionId?: string;
    }
  | { kind: "lore_category"; category: LoreCategory }
  | { kind: "lore_card"; id: string; category: LoreCategory }
  | { kind: "matter"; region: "front_matter" | "back_matter" }
  | { kind: "trash_root" }
  | { kind: "trash_item"; id: string; trashType: TrashItem["trash_type"] };

type Props = {
  tree: TreeNode;
  frontMatter: TreeNode;
  backMatter: TreeNode;
  loreCards: LoreCard[];
  trashItems: TrashItem[];
  selectedSceneId: string | null;
  selectedLoreId: string | null;
  readOnly?: boolean;
  projectSlug?: string;
  onSelectScene: (sceneId: string) => void;
  onSelectLore: (cardId: string | null) => void;
  onReorder: (folderRelpath: string, order: string[]) => Promise<void>;
  onMoveNode: (req: MoveNodeRequest) => Promise<void>;
  onRenameNode: (
    kind: NodeKind,
    id: string,
    folderRelpath: string,
    title: string
  ) => Promise<void>;
  onCreateNode: (req: CreateNodeRequest) => Promise<CreateNodeResult>;
  onDeleteNode: (req: DeleteNodeRequest) => Promise<void>;
  onRestoreTrash: (itemId: string) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
  onCreateLore: (category: LoreCategory) => Promise<void>;
  onSetChapterHeaderImage?: (
    folderRelpath: string,
    headerImage: string | null
  ) => Promise<void>;
};

type Editing = {
  kind: NodeKind;
  id: string;
  folderRelpath: string;
  draft: string;
};

function menuItemClass() {
  return cn(
    "relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none",
    "data-[highlighted]:bg-ink-100 data-[disabled]:pointer-events-none data-[disabled]:opacity-40"
  );
}

function RenameInput({
  value,
  onChange,
  onCommit,
  onCancel,
}: {
  value: string;
  onChange: (v: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <input
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          onCommit();
        } else if (e.key === "Escape") {
          e.preventDefault();
          onCancel();
        }
      }}
      onBlur={() => onCommit()}
      className="min-w-0 flex-1 rounded border border-ink-300 bg-paper px-1 py-0.5 text-sm text-ink-900 outline-none focus:border-ink-500"
    />
  );
}

function FolderHeader({
  id,
  label,
  icon,
  open,
  selected,
  onToggle,
  onSelect,
  depth = 0,
  menu,
}: {
  id: string;
  label: string;
  icon: React.ReactNode;
  open: boolean;
  selected?: boolean;
  onToggle: () => void;
  onSelect?: () => void;
  depth?: number;
  menu?: React.ReactNode;
}) {
  const body = (
    <div
      role="button"
      tabIndex={0}
      className={cn(
        "flex w-full cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-left text-sm font-medium",
        selected ? "bg-ink-800 text-paper" : "text-ink-800 hover:bg-ink-100"
      )}
      style={{ paddingLeft: 8 + depth * 14 }}
      onClick={() => {
        onSelect?.();
        onToggle();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect?.();
          onToggle();
        }
      }}
    >
      {open ? (
        <ChevronDown className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <ChevronRight className="h-3.5 w-3.5 shrink-0" />
      )}
      <span className="shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
    </div>
  );
  if (!menu) return <div key={id}>{body}</div>;
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{body}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          className="z-50 min-w-[10rem] rounded-md border border-ink-200 bg-paper p-1 shadow-md"
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          {menu}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

function SortableRow({
  id,
  depth,
  label,
  icon,
  selected,
  onClick,
  trailing,
  kind,
  editing,
  draft,
  onDraftChange,
  onCommit,
  onCancel,
  onStartRename,
  onAddSibling,
  onAddChild,
  onDelete,
  onSetHeaderImage,
  onClearHeaderImage,
  disabled,
  droppable,
}: {
  id: string;
  depth: number;
  label: string;
  icon: React.ReactNode;
  selected?: boolean;
  onClick?: () => void;
  trailing?: React.ReactNode;
  kind: "chapter" | "scene";
  editing: boolean;
  draft: string;
  onDraftChange: (v: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  onStartRename: () => void;
  onAddSibling?: () => void;
  onAddChild?: () => void;
  onDelete?: () => void;
  onSetHeaderImage?: () => void;
  onClearHeaderImage?: () => void;
  disabled?: boolean;
  droppable?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id, disabled: editing || disabled });
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `drop:${id}`,
    disabled: !droppable || disabled,
  });

  const ref = (node: HTMLDivElement | null) => {
    setNodeRef(node);
    if (droppable) setDropRef(node);
  };

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild disabled={disabled}>
        <div
          ref={ref}
          style={{
            transform: CSS.Transform.toString(transform),
            transition,
            paddingLeft: 8 + depth * 14,
          }}
          className={cn(
            "group flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-sm",
            selected ? "bg-ink-800 text-paper" : "text-ink-800 hover:bg-ink-100",
            isDragging && "opacity-60",
            isOver && "ring-1 ring-ink-400"
          )}
          onClick={editing ? undefined : onClick}
          onDoubleClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            if (!editing && !disabled) onStartRename();
          }}
          {...attributes}
          {...(editing ? {} : listeners)}
        >
          {trailing}
          <span className="shrink-0">{icon}</span>
          {editing ? (
            <RenameInput
              value={draft}
              onChange={onDraftChange}
              onCommit={onCommit}
              onCancel={onCancel}
            />
          ) : (
            <span className="truncate">{label}</span>
          )}
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          className="z-50 min-w-[10rem] rounded-md border border-ink-200 bg-paper p-1 shadow-md"
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <ContextMenu.Item
            disabled={disabled}
            className={menuItemClass()}
            onSelect={() => onStartRename()}
          >
            Rename
          </ContextMenu.Item>
          {onAddSibling && (
            <ContextMenu.Item
              disabled={disabled}
              className={menuItemClass()}
              onSelect={() => onAddSibling()}
            >
              {kind === "chapter" ? "Add Chapter" : "Add Scene"}
            </ContextMenu.Item>
          )}
          {kind === "chapter" && onAddChild && (
            <ContextMenu.Item
              disabled={disabled}
              className={menuItemClass()}
              onSelect={() => onAddChild()}
            >
              Add Scene
            </ContextMenu.Item>
          )}
          {onDelete && (
            <ContextMenu.Item
              disabled={disabled}
              className={menuItemClass()}
              onSelect={() => onDelete()}
            >
              Delete
            </ContextMenu.Item>
          )}
          {kind === "chapter" && onSetHeaderImage && (
            <ContextMenu.Item
              disabled={disabled}
              className={menuItemClass()}
              onSelect={() => onSetHeaderImage()}
            >
              Set header image…
            </ContextMenu.Item>
          )}
          {kind === "chapter" && onClearHeaderImage && (
            <ContextMenu.Item
              disabled={disabled}
              className={menuItemClass()}
              onSelect={() => onClearHeaderImage()}
            >
              Clear header image
            </ContextMenu.Item>
          )}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

function findSceneParent(
  tree: TreeNode,
  sceneId: string
): { sectionId: string; chapterId: string; chapterPath: string } | null {
  for (const section of tree.children ?? []) {
    if (section.type !== "section") continue;
    for (const chapter of section.children ?? []) {
      if (chapter.type !== "chapter") continue;
      if ((chapter.children ?? []).some((s) => s.id === sceneId)) {
        return {
          sectionId: section.id,
          chapterId: chapter.id,
          chapterPath: `manuscript/${section.id}/${chapter.id}`,
        };
      }
    }
  }
  return null;
}

const LORE_FOLDERS: { category: LoreCategory; label: string }[] = [
  { category: "character", label: "Characters" },
  { category: "location", label: "Locations" },
  { category: "lore", label: "Lore" },
];

export function Binder({
  tree,
  frontMatter,
  backMatter,
  loreCards,
  trashItems,
  selectedSceneId,
  selectedLoreId,
  readOnly = false,
  projectSlug,
  onSelectScene,
  onSelectLore,
  onReorder,
  onMoveNode,
  onRenameNode,
  onCreateNode,
  onDeleteNode,
  onRestoreTrash,
  onEmptyTrash,
  onCreateLore,
  onSetChapterHeaderImage,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({
    "region:front_matter": false,
    "region:back_matter": false,
    "region:lore": false,
    "region:trash": false,
  });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [headerPickerPath, setHeaderPickerPath] = useState<string | null>(null);
  const [selection, setSelection] = useState<BinderSelection | null>(null);
  const [creating, setCreating] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const isOpen = (id: string, fallback = true) =>
    open[id] === undefined ? fallback : open[id];

  const toggle = (id: string) =>
    setOpen((prev) => ({ ...prev, [id]: !isOpen(id) }));

  const ensureOpen = (id: string) =>
    setOpen((prev) => ({ ...prev, [id]: true }));

  const sections = useMemo(
    () => (tree.children ?? []).filter((n) => n.type === "section"),
    [tree]
  );

  const chapterParentMap = useMemo(() => {
    const map = new Map<string, { sectionId: string; sectionPath: string }>();
    for (const section of sections) {
      for (const chapter of section.children ?? []) {
        if (chapter.type === "chapter") {
          map.set(chapter.id, {
            sectionId: section.id,
            sectionPath: `manuscript/${section.id}`,
          });
        }
      }
    }
    return map;
  }, [sections]);

  const sceneParentMap = useMemo(() => {
    const map = new Map<
      string,
      { chapterPath: string; sectionId: string; chapterId: string }
    >();
    for (const section of sections) {
      for (const chapter of section.children ?? []) {
        if (chapter.type !== "chapter") continue;
        const chapterPath = `manuscript/${section.id}/${chapter.id}`;
        for (const scene of chapter.children ?? []) {
          if (scene.type === "scene") {
            map.set(scene.id, {
              chapterPath,
              sectionId: section.id,
              chapterId: chapter.id,
            });
          }
        }
      }
    }
    return map;
  }, [sections]);

  useEffect(() => {
    if (!selectedSceneId) return;
    const parent = findSceneParent(tree, selectedSceneId);
    if (parent) {
      setSelection({
        kind: "scene",
        id: selectedSceneId,
        parentRelpath: parent.chapterPath,
        renameRelpath: parent.chapterPath,
        sectionId: parent.sectionId,
      });
      return;
    }
    for (const region of [frontMatter, backMatter]) {
      if ((region.children ?? []).some((s) => s.id === selectedSceneId)) {
        const rel =
          region.type === "front_matter"
            ? "front_matter/default"
            : "back_matter/default";
        setSelection({
          kind: "scene",
          id: selectedSceneId,
          parentRelpath: rel,
          renameRelpath: rel,
        });
      }
    }
  }, [selectedSceneId, tree, frontMatter, backMatter]);

  const startRename = (
    kind: NodeKind,
    id: string,
    folderRelpath: string,
    title: string
  ) => {
    if (readOnly) return;
    setEditing({ kind, id, folderRelpath, draft: title });
  };

  const cancelRename = () => setEditing(null);

  const commitRename = async () => {
    if (!editing) return;
    const next = editing.draft.trim();
    const current = editing;
    setEditing(null);
    if (!next) return;
    await onRenameNode(current.kind, current.id, current.folderRelpath, next);
  };

  const isEditing = (kind: NodeKind, id: string) =>
    editing?.kind === kind && editing.id === id;

  const isSelected = (kind: string, id: string) => {
    if (!selection) return false;
    if (selection.kind === "lore_card") return kind === "lore_card" && selection.id === id;
    if (selection.kind === "trash_item") return kind === "trash_item" && selection.id === id;
    if ("id" in selection) return selection.kind === kind && selection.id === id;
    return false;
  };

  const createAndRename = async (req: CreateNodeRequest) => {
    if (readOnly || creating) return;
    setCreating(true);
    try {
      const result = await onCreateNode(req);
      const node = result.node;
      const kind = node.type as NodeKind;
      if (kind === "section") {
        setSelection({
          kind: "section",
          id: node.id,
          parentRelpath: "manuscript",
          renameRelpath: `manuscript/${node.id}`,
        });
        startRename("section", node.id, `manuscript/${node.id}`, node.title);
      } else if (kind === "chapter") {
        const sectionId = req.parentRelpath.split("/")[1];
        if (sectionId) ensureOpen(sectionId);
        setSelection({
          kind: "chapter",
          id: node.id,
          parentRelpath: req.parentRelpath,
          renameRelpath: `${req.parentRelpath}/${node.id}`,
          sectionId,
        });
        startRename(
          "chapter",
          node.id,
          `${req.parentRelpath}/${node.id}`,
          node.title
        );
      } else {
        const parts = req.parentRelpath.split("/");
        if (parts[0] === "manuscript") {
          if (parts[1]) ensureOpen(parts[1]);
          if (parts[2]) ensureOpen(parts[2]);
        } else {
          ensureOpen(`region:${parts[0]}`);
        }
        setSelection({
          kind: "scene",
          id: node.id,
          parentRelpath: req.parentRelpath,
          renameRelpath: req.parentRelpath,
        });
        onSelectScene(node.id);
        startRename("scene", node.id, req.parentRelpath, node.title);
      }
    } finally {
      setCreating(false);
    }
  };

  const handlePlus = () => {
    if (readOnly || creating) return;
    if (!selection) {
      void createAndRename({
        kind: "section",
        parentRelpath: "manuscript",
        afterId: null,
      });
      return;
    }
    if (selection.kind === "lore_category") {
      void onCreateLore(selection.category);
      return;
    }
    if (selection.kind === "matter") {
      const rel =
        selection.region === "front_matter"
          ? "front_matter/default"
          : "back_matter/default";
      void createAndRename({
        kind: "scene",
        parentRelpath: rel,
        afterId: null,
      });
      return;
    }
    if (
      selection.kind === "section" ||
      selection.kind === "chapter" ||
      selection.kind === "scene"
    ) {
      void createAndRename({
        kind: selection.kind,
        parentRelpath: selection.parentRelpath,
        afterId: selection.id,
      });
    }
  };

  const handleDeleteSelection = useCallback(async () => {
    if (readOnly || editing || !selection) return;
    if (selection.kind === "scene") {
      await onDeleteNode({ kind: "scene", id: selection.id });
    } else if (selection.kind === "chapter" && selection.sectionId) {
      await onDeleteNode({
        kind: "chapter",
        id: selection.id,
        sectionId: selection.sectionId,
      });
    } else if (selection.kind === "section") {
      await onDeleteNode({ kind: "section", id: selection.id });
    } else if (selection.kind === "lore_card") {
      await onDeleteNode({ kind: "lore", id: selection.id });
    }
  }, [readOnly, editing, selection, onDeleteNode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!rootRef.current) return;
      const focusInBinder =
        rootRef.current === document.activeElement ||
        rootRef.current.contains(document.activeElement);
      if (!focusInBinder) return;
      if (editing) return;
      e.preventDefault();
      void handleDeleteSelection();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, handleDeleteSelection]);

  const handleChapterDragEnd = async (
    event: DragEndEvent,
    section: TreeNode,
    sectionPath: string
  ) => {
    const { active, over } = event;
    // #region agent log
    {
      const overId0 = over ? String(over.id) : null;
      const src0 = chapterParentMap.get(String(active.id));
      const tgt0 =
        overId0?.startsWith("drop:")
          ? chapterParentMap.get(overId0.slice(5))
          : chapterParentMap.get(overId0 || "");
      fetch("http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Debug-Session-Id": "c80e2d",
        },
        body: JSON.stringify({
          sessionId: "c80e2d",
          runId: "pre-fix",
          hypothesisId: "A",
          location: "Binder.tsx:handleChapterDragEnd",
          message: "chapter drag end",
          data: {
            sectionPath,
            activeId: String(active.id),
            overId: overId0,
            sourceSection: src0?.sectionPath ?? null,
            targetSection: tgt0?.sectionPath ?? null,
            crossParent:
              !!(src0 && tgt0 && src0.sectionPath !== tgt0.sectionPath),
            mapSize: chapterParentMap.size,
          },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
    }
    // #endregion
    if (!over || active.id === over.id) return;
    const overId = String(over.id);
    if (overId.startsWith("drop:")) {
      const targetChapterId = overId.slice(5);
      const target = chapterParentMap.get(targetChapterId);
      const source = chapterParentMap.get(String(active.id));
      if (target && source && target.sectionPath !== source.sectionPath) {
        // #region agent log
        fetch("http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Debug-Session-Id": "c80e2d",
          },
          body: JSON.stringify({
            sessionId: "c80e2d",
            runId: "pre-fix",
            hypothesisId: "C",
            location: "Binder.tsx:handleChapterDragEnd",
            message: "chapter cross-parent move branch",
            data: {
              id: String(active.id),
              from: source.sectionPath,
              to: target.sectionPath,
              afterId: targetChapterId,
            },
            timestamp: Date.now(),
          }),
        }).catch(() => {});
        // #endregion
        await onMoveNode({
          kind: "chapter",
          id: String(active.id),
          fromParentRelpath: source.sectionPath,
          toParentRelpath: target.sectionPath,
          afterId: targetChapterId,
        });
        return;
      }
      // #region agent log
      fetch("http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Debug-Session-Id": "c80e2d",
        },
        body: JSON.stringify({
          sessionId: "c80e2d",
          runId: "pre-fix",
          hypothesisId: "B",
          location: "Binder.tsx:handleChapterDragEnd",
          message: "drop: hit but cross-parent skipped",
          data: {
            overId,
            hasTarget: !!target,
            hasSource: !!source,
            sameParent: target && source && target.sectionPath === source.sectionPath,
          },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
    }
    const kids = (section.children ?? []).filter((c) => c.type === "chapter");
    const ids = kids.map((k) => k.id);
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(overId);
    if (oldIndex < 0 || newIndex < 0) {
      // #region agent log
      fetch("http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Debug-Session-Id": "c80e2d",
        },
        body: JSON.stringify({
          sessionId: "c80e2d",
          runId: "pre-fix",
          hypothesisId: "A",
          location: "Binder.tsx:handleChapterDragEnd",
          message: "chapter reorder aborted (index miss)",
          data: { oldIndex, newIndex, overId, ids },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
      return;
    }
    if (oldIndex === newIndex) return;
    await onReorder(sectionPath, arrayMove(ids, oldIndex, newIndex));
  };

  const handleSceneDragEnd = async (
    event: DragEndEvent,
    chapter: TreeNode,
    chapterPath: string
  ) => {
    const { active, over } = event;
    // #region agent log
    {
      const overId0 = over ? String(over.id) : null;
      fetch("http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Debug-Session-Id": "c80e2d",
        },
        body: JSON.stringify({
          sessionId: "c80e2d",
          runId: "pre-fix",
          hypothesisId: "A",
          location: "Binder.tsx:handleSceneDragEnd",
          message: "scene drag end",
          data: {
            chapterPath,
            activeId: String(active.id),
            overId: overId0,
            source: sceneParentMap.get(String(active.id)) ?? null,
            isDropPrefixed: !!overId0?.startsWith("drop:"),
            targetInSceneMap: overId0
              ? !!sceneParentMap.get(
                  overId0.startsWith("drop:") ? overId0.slice(5) : overId0
                )
              : false,
            targetInChapterMap: overId0
              ? !!chapterParentMap.get(
                  overId0.startsWith("drop:") ? overId0.slice(5) : overId0
                )
              : false,
          },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
    }
    // #endregion
    if (!over || active.id === over.id) return;
    const overId = String(over.id);
    if (overId.startsWith("drop:")) {
      const targetId = overId.slice(5);
      const targetScene = sceneParentMap.get(targetId);
      const targetChapter = chapterParentMap.get(targetId);
      const source = sceneParentMap.get(String(active.id));
      if (!source) return;
      if (targetScene && targetScene.chapterPath !== source.chapterPath) {
        // #region agent log
        fetch("http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Debug-Session-Id": "c80e2d",
          },
          body: JSON.stringify({
            sessionId: "c80e2d",
            runId: "pre-fix",
            hypothesisId: "C",
            location: "Binder.tsx:handleSceneDragEnd",
            message: "scene cross-parent via target scene",
            data: {
              id: String(active.id),
              from: source.chapterPath,
              to: targetScene.chapterPath,
              afterId: targetId,
            },
            timestamp: Date.now(),
          }),
        }).catch(() => {});
        // #endregion
        await onMoveNode({
          kind: "scene",
          id: String(active.id),
          fromParentRelpath: source.chapterPath,
          toParentRelpath: targetScene.chapterPath,
          afterId: targetId,
        });
        return;
      }
      if (targetChapter) {
        const toPath = `manuscript/${targetChapter.sectionId}/${targetId}`;
        if (toPath !== source.chapterPath) {
          // #region agent log
          fetch(
            "http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Debug-Session-Id": "c80e2d",
              },
              body: JSON.stringify({
                sessionId: "c80e2d",
                runId: "pre-fix",
                hypothesisId: "C",
                location: "Binder.tsx:handleSceneDragEnd",
                message: "scene cross-parent via target chapter",
                data: {
                  id: String(active.id),
                  from: source.chapterPath,
                  to: toPath,
                },
                timestamp: Date.now(),
              }),
            }
          ).catch(() => {});
          // #endregion
          await onMoveNode({
            kind: "scene",
            id: String(active.id),
            fromParentRelpath: source.chapterPath,
            toParentRelpath: toPath,
            afterId: null,
          });
          return;
        }
      }
    }
    const kids = (chapter.children ?? []).filter((s) => s.type === "scene");
    const ids = kids.map((k) => k.id);
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(overId);
    if (oldIndex < 0 || newIndex < 0) {
      // #region agent log
      fetch("http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Debug-Session-Id": "c80e2d",
        },
        body: JSON.stringify({
          sessionId: "c80e2d",
          runId: "pre-fix",
          hypothesisId: "E",
          location: "Binder.tsx:handleSceneDragEnd",
          message: "scene reorder aborted (index miss — likely foreign over)",
          data: { oldIndex, newIndex, overId, ids },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
      // #endregion
      return;
    }
    await onReorder(chapterPath, arrayMove(ids, oldIndex, newIndex));
  };

  const handleMatterSceneDragEnd = async (
    event: DragEndEvent,
    parentRelpath: string,
    parent: TreeNode
  ) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const kids = (parent.children ?? []).filter((s) => s.type === "scene");
    const ids = kids.map((k) => k.id);
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    await onReorder(parentRelpath, arrayMove(ids, oldIndex, newIndex));
  };

  const trashGroups = useMemo(() => {
    const groups = new Map<string, TrashItem[]>();
    for (const item of trashItems) {
      const key = item.original_parent_title || "Unknown";
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    }
    return [...groups.entries()];
  }, [trashItems]);

  const renderMatter = (
    region: "front_matter" | "back_matter",
    node: TreeNode,
    icon: React.ReactNode
  ) => {
    const regionKey = `region:${region}`;
    const relpath =
      region === "front_matter" ? "front_matter/default" : "back_matter/default";
    const scenes = (node.children ?? []).filter((s) => s.type === "scene");
    return (
      <div>
        <FolderHeader
          id={regionKey}
          label={node.title || (region === "front_matter" ? "Front Matter" : "Back Matter")}
          icon={icon}
          open={isOpen(regionKey, false)}
          selected={
            selection?.kind === "matter" && selection.region === region
          }
          onToggle={() => toggle(regionKey)}
          onSelect={() => setSelection({ kind: "matter", region })}
          menu={
            !readOnly ? (
              <ContextMenu.Item
                className={menuItemClass()}
                onSelect={() =>
                  void createAndRename({
                    kind: "scene",
                    parentRelpath: relpath,
                    afterId: null,
                  })
                }
              >
                Add Scene
              </ContextMenu.Item>
            ) : null
          }
        />
        {isOpen(regionKey, false) && (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={(e) => void handleMatterSceneDragEnd(e, relpath, node)}
          >
            <SortableContext
              items={scenes.map((s) => s.id)}
              strategy={verticalListSortingStrategy}
            >
              {scenes.map((scene) => (
                <SortableRow
                  key={scene.id}
                  id={scene.id}
                  depth={1}
                  label={scene.title}
                  kind="scene"
                  disabled={readOnly}
                  icon={<FileText className="h-3.5 w-3.5" />}
                  selected={
                    selectedSceneId === scene.id || isSelected("scene", scene.id)
                  }
                  onClick={() => {
                    setSelection({
                      kind: "scene",
                      id: scene.id,
                      parentRelpath: relpath,
                      renameRelpath: relpath,
                    });
                    onSelectScene(scene.id);
                  }}
                  editing={isEditing("scene", scene.id)}
                  draft={
                    isEditing("scene", scene.id) && editing
                      ? editing.draft
                      : scene.title
                  }
                  onDraftChange={(v) =>
                    setEditing((prev) => (prev ? { ...prev, draft: v } : prev))
                  }
                  onCommit={() => void commitRename()}
                  onCancel={cancelRename}
                  onStartRename={() =>
                    startRename("scene", scene.id, relpath, scene.title)
                  }
                  onAddSibling={() =>
                    void createAndRename({
                      kind: "scene",
                      parentRelpath: relpath,
                      afterId: scene.id,
                    })
                  }
                  onDelete={() =>
                    void onDeleteNode({ kind: "scene", id: scene.id })
                  }
                />
              ))}
            </SortableContext>
          </DndContext>
        )}
      </div>
    );
  };

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      className="flex h-full flex-col bg-ink-50 outline-none"
    >
      <div className="border-b border-ink-200 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <p className="font-sans text-xs font-semibold uppercase tracking-wide text-ink-500">
            Binder
          </p>
          <button
            type="button"
            title="New item"
            disabled={readOnly || creating}
            onClick={handlePlus}
            className={cn(
              "rounded p-0.5 text-ink-600 hover:bg-ink-100 hover:text-ink-900",
              "disabled:pointer-events-none disabled:opacity-40"
            )}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        <p className="truncate font-display text-base text-ink-900">
          {tree.title}
        </p>
      </div>
      <ScrollArea className="flex-1">
        <div className="space-y-1 p-2">
          {sections.map((section) => {
            const sectionPath = `manuscript/${section.id}`;
            const sectionEditing = isEditing("section", section.id);
            return (
              <div key={section.id}>
                <ContextMenu.Root>
                  <ContextMenu.Trigger asChild disabled={readOnly}>
                    <div
                      role="button"
                      tabIndex={0}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-left text-sm font-medium",
                        isSelected("section", section.id)
                          ? "bg-ink-800 text-paper"
                          : "text-ink-800 hover:bg-ink-100"
                      )}
                      style={{ paddingLeft: 8 }}
                      onClick={() => {
                        setSelection({
                          kind: "section",
                          id: section.id,
                          parentRelpath: "manuscript",
                          renameRelpath: sectionPath,
                        });
                        if (!sectionEditing) toggle(section.id);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        startRename(
                          "section",
                          section.id,
                          sectionPath,
                          section.title
                        );
                      }}
                    >
                      {isOpen(section.id) ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <Folder
                        className={tintIcon(
                          "rq-tint-amber",
                          isSelected("section", section.id)
                        )}
                      />
                      {sectionEditing && editing ? (
                        <RenameInput
                          value={editing.draft}
                          onChange={(v) =>
                            setEditing((prev) =>
                              prev ? { ...prev, draft: v } : prev
                            )
                          }
                          onCommit={() => void commitRename()}
                          onCancel={cancelRename}
                        />
                      ) : (
                        <span className="truncate">{section.title}</span>
                      )}
                    </div>
                  </ContextMenu.Trigger>
                  <ContextMenu.Portal>
                    <ContextMenu.Content
                      className="z-50 min-w-[10rem] rounded-md border border-ink-200 bg-paper p-1 shadow-md"
                      onCloseAutoFocus={(e) => e.preventDefault()}
                    >
                      <ContextMenu.Item
                        disabled={readOnly}
                        className={menuItemClass()}
                        onSelect={() =>
                          startRename(
                            "section",
                            section.id,
                            sectionPath,
                            section.title
                          )
                        }
                      >
                        Rename
                      </ContextMenu.Item>
                      <ContextMenu.Item
                        disabled={readOnly || creating}
                        className={menuItemClass()}
                        onSelect={() =>
                          void createAndRename({
                            kind: "section",
                            parentRelpath: "manuscript",
                            afterId: section.id,
                          })
                        }
                      >
                        Add Section
                      </ContextMenu.Item>
                      <ContextMenu.Item
                        disabled={readOnly || creating}
                        className={menuItemClass()}
                        onSelect={() =>
                          void createAndRename({
                            kind: "chapter",
                            parentRelpath: sectionPath,
                            afterId: null,
                          })
                        }
                      >
                        Add Chapter
                      </ContextMenu.Item>
                      <ContextMenu.Item
                        disabled={readOnly}
                        className={menuItemClass()}
                        onSelect={() =>
                          void onDeleteNode({
                            kind: "section",
                            id: section.id,
                          })
                        }
                      >
                        Delete
                      </ContextMenu.Item>
                    </ContextMenu.Content>
                  </ContextMenu.Portal>
                </ContextMenu.Root>
                {isOpen(section.id) && (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={(e) =>
                      void handleChapterDragEnd(e, section, sectionPath)
                    }
                  >
                    <SortableContext
                      items={(section.children ?? [])
                        .filter((c) => c.type === "chapter")
                        .map((c) => c.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      {(section.children ?? [])
                        .filter((c) => c.type === "chapter")
                        .map((chapter) => {
                          const chapterPath = `${sectionPath}/${chapter.id}`;
                          return (
                            <div key={chapter.id}>
                              <SortableRow
                                id={chapter.id}
                                depth={1}
                                label={chapter.title}
                                kind="chapter"
                                icon={
                                  <Folder
                                    className={tintIcon(
                                      "rq-tint-amber",
                                      isSelected("chapter", chapter.id)
                                    )}
                                  />
                                }
                                disabled={readOnly}
                                droppable
                                selected={isSelected("chapter", chapter.id)}
                                onClick={() =>
                                  setSelection({
                                    kind: "chapter",
                                    id: chapter.id,
                                    parentRelpath: sectionPath,
                                    renameRelpath: chapterPath,
                                    sectionId: section.id,
                                  })
                                }
                                editing={isEditing("chapter", chapter.id)}
                                draft={
                                  isEditing("chapter", chapter.id) && editing
                                    ? editing.draft
                                    : chapter.title
                                }
                                onDraftChange={(v) =>
                                  setEditing((prev) =>
                                    prev ? { ...prev, draft: v } : prev
                                  )
                                }
                                onCommit={() => void commitRename()}
                                onCancel={cancelRename}
                                onStartRename={() =>
                                  startRename(
                                    "chapter",
                                    chapter.id,
                                    chapterPath,
                                    chapter.title
                                  )
                                }
                                onAddSibling={() =>
                                  void createAndRename({
                                    kind: "chapter",
                                    parentRelpath: sectionPath,
                                    afterId: chapter.id,
                                  })
                                }
                                onAddChild={() =>
                                  void createAndRename({
                                    kind: "scene",
                                    parentRelpath: chapterPath,
                                    afterId: null,
                                  })
                                }
                                onDelete={() =>
                                  void onDeleteNode({
                                    kind: "chapter",
                                    id: chapter.id,
                                    sectionId: section.id,
                                  })
                                }
                                onSetHeaderImage={
                                  projectSlug && onSetChapterHeaderImage
                                    ? () => setHeaderPickerPath(chapterPath)
                                    : undefined
                                }
                                onClearHeaderImage={
                                  onSetChapterHeaderImage
                                    ? () =>
                                        void onSetChapterHeaderImage(
                                          chapterPath,
                                          null
                                        )
                                    : undefined
                                }
                                trailing={
                                  <button
                                    type="button"
                                    className="shrink-0"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggle(chapter.id);
                                    }}
                                  >
                                    {isOpen(chapter.id) ? (
                                      <ChevronDown className="h-3 w-3" />
                                    ) : (
                                      <ChevronRight className="h-3 w-3" />
                                    )}
                                  </button>
                                }
                              />
                              {isOpen(chapter.id) && (
                                <DndContext
                                  sensors={sensors}
                                  collisionDetection={closestCenter}
                                  onDragEnd={(e) =>
                                    void handleSceneDragEnd(
                                      e,
                                      chapter,
                                      chapterPath
                                    )
                                  }
                                >
                                  <SortableContext
                                    items={(chapter.children ?? [])
                                      .filter((s) => s.type === "scene")
                                      .map((s) => s.id)}
                                    strategy={verticalListSortingStrategy}
                                  >
                                    {(chapter.children ?? [])
                                      .filter((s) => s.type === "scene")
                                      .map((scene) => (
                                        <SortableRow
                                          key={scene.id}
                                          id={scene.id}
                                          depth={2}
                                          label={scene.title}
                                          kind="scene"
                                          disabled={readOnly}
                                          icon={
                                            <FileText className="h-3.5 w-3.5" />
                                          }
                                          selected={
                                            selectedSceneId === scene.id ||
                                            isSelected("scene", scene.id)
                                          }
                                          onClick={() => {
                                            setSelection({
                                              kind: "scene",
                                              id: scene.id,
                                              parentRelpath: chapterPath,
                                              renameRelpath: chapterPath,
                                              sectionId: section.id,
                                            });
                                            onSelectScene(scene.id);
                                          }}
                                          editing={isEditing("scene", scene.id)}
                                          draft={
                                            isEditing("scene", scene.id) &&
                                            editing
                                              ? editing.draft
                                              : scene.title
                                          }
                                          onDraftChange={(v) =>
                                            setEditing((prev) =>
                                              prev
                                                ? { ...prev, draft: v }
                                                : prev
                                            )
                                          }
                                          onCommit={() => void commitRename()}
                                          onCancel={cancelRename}
                                          onStartRename={() =>
                                            startRename(
                                              "scene",
                                              scene.id,
                                              chapterPath,
                                              scene.title
                                            )
                                          }
                                          onAddSibling={() =>
                                            void createAndRename({
                                              kind: "scene",
                                              parentRelpath: chapterPath,
                                              afterId: scene.id,
                                            })
                                          }
                                          onDelete={() =>
                                            void onDeleteNode({
                                              kind: "scene",
                                              id: scene.id,
                                            })
                                          }
                                        />
                                      ))}
                                  </SortableContext>
                                </DndContext>
                              )}
                            </div>
                          );
                        })}
                    </SortableContext>
                  </DndContext>
                )}
              </div>
            );
          })}

          <div className="my-2 border-t border-ink-200" />

          {renderMatter(
            "front_matter",
            frontMatter,
            <BookOpen
              className={tintIcon(
                "rq-tint-teal",
                selection?.kind === "matter" && selection.region === "front_matter"
              )}
            />
          )}
          {renderMatter(
            "back_matter",
            backMatter,
            <BookMarked
              className={tintIcon(
                "rq-tint-orange",
                selection?.kind === "matter" && selection.region === "back_matter"
              )}
            />
          )}

          <div>
            <FolderHeader
              id="region:lore"
              label="Lore"
              icon={<Library className={tintIcon("rq-tint-indigo")} />}
              open={isOpen("region:lore", false)}
              onToggle={() => toggle("region:lore")}
            />
            {isOpen("region:lore", false) &&
              LORE_FOLDERS.map(({ category, label }) => {
                const folderKey = `lore:${category}`;
                const cards = loreCards.filter((c) => c.category === category);
                const { Icon, tint } = LORE_CATEGORY_ICONS[category];
                const loreCatSelected =
                  selection?.kind === "lore_category" &&
                  selection.category === category;
                return (
                  <div key={category}>
                    <FolderHeader
                      id={folderKey}
                      label={label}
                      icon={<Icon className={tintIcon(tint, loreCatSelected)} />}
                      open={isOpen(folderKey, false)}
                      depth={1}
                      selected={loreCatSelected}
                      onToggle={() => toggle(folderKey)}
                      onSelect={() =>
                        setSelection({ kind: "lore_category", category })
                      }
                      menu={
                        !readOnly ? (
                          <ContextMenu.Item
                            className={menuItemClass()}
                            onSelect={() => void onCreateLore(category)}
                          >
                            Add {label.replace(/s$/, "")}
                          </ContextMenu.Item>
                        ) : null
                      }
                    />
                    {isOpen(folderKey, false) &&
                      cards.map((card) => (
                        <ContextMenu.Root key={card.id}>
                          <ContextMenu.Trigger asChild>
                            <div
                              role="button"
                              tabIndex={0}
                              className={cn(
                                "flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-sm",
                                selectedLoreId === card.id ||
                                  isSelected("lore_card", card.id)
                                  ? "bg-ink-800 text-paper"
                                  : "text-ink-800 hover:bg-ink-100"
                              )}
                              style={{ paddingLeft: 8 + 2 * 14 }}
                              onClick={() => {
                                setSelection({
                                  kind: "lore_card",
                                  id: card.id,
                                  category,
                                });
                                onSelectLore(card.id);
                              }}
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0 opacity-70" />
                              <span className="truncate">{card.name}</span>
                            </div>
                          </ContextMenu.Trigger>
                          <ContextMenu.Portal>
                            <ContextMenu.Content
                              className="z-50 min-w-[10rem] rounded-md border border-ink-200 bg-paper p-1 shadow-md"
                              onCloseAutoFocus={(e) => e.preventDefault()}
                            >
                              <ContextMenu.Item
                                disabled={readOnly}
                                className={menuItemClass()}
                                onSelect={() =>
                                  void onDeleteNode({
                                    kind: "lore",
                                    id: card.id,
                                  })
                                }
                              >
                                Delete
                              </ContextMenu.Item>
                            </ContextMenu.Content>
                          </ContextMenu.Portal>
                        </ContextMenu.Root>
                      ))}
                  </div>
                );
              })}
          </div>

          <div>
            <FolderHeader
              id="region:trash"
              label="Trash"
              icon={
                <Trash2
                  className={tintIcon(
                    "text-ink-500",
                    selection?.kind === "trash_root"
                  )}
                />
              }
              open={isOpen("region:trash", false)}
              selected={selection?.kind === "trash_root"}
              onToggle={() => toggle("region:trash")}
              onSelect={() => setSelection({ kind: "trash_root" })}
              menu={
                !readOnly ? (
                  <ContextMenu.Item
                    className={menuItemClass()}
                    onSelect={() => {
                      if (
                        window.confirm(
                          "Permanently delete all items in Trash? This cannot be undone."
                        )
                      ) {
                        void onEmptyTrash();
                      }
                    }}
                  >
                    Empty Trash…
                  </ContextMenu.Item>
                ) : null
              }
            />
            {isOpen("region:trash", false) &&
              trashGroups.map(([groupTitle, items]) => {
                const groupKey = `trash-group:${groupTitle}`;
                return (
                  <div key={groupTitle}>
                    <FolderHeader
                      id={groupKey}
                      label={groupTitle}
                      icon={<Folder className={tintIcon("rq-tint-amber")} />}
                      open={isOpen(groupKey, true)}
                      depth={1}
                      onToggle={() => toggle(groupKey)}
                    />
                    {isOpen(groupKey, true) &&
                      items.map((item) => (
                        <ContextMenu.Root key={`${item.trash_type}:${item.id}`}>
                          <ContextMenu.Trigger asChild>
                            <div
                              role="button"
                              tabIndex={0}
                              className={cn(
                                "flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-sm",
                                isSelected("trash_item", item.id)
                                  ? "bg-ink-800 text-paper"
                                  : "text-ink-800 hover:bg-ink-100"
                              )}
                              style={{ paddingLeft: 8 + 2 * 14 }}
                              onClick={() =>
                                setSelection({
                                  kind: "trash_item",
                                  id: item.id,
                                  trashType: item.trash_type,
                                })
                              }
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0 opacity-70" />
                              <span className="truncate">{item.title}</span>
                            </div>
                          </ContextMenu.Trigger>
                          <ContextMenu.Portal>
                            <ContextMenu.Content
                              className="z-50 min-w-[10rem] rounded-md border border-ink-200 bg-paper p-1 shadow-md"
                              onCloseAutoFocus={(e) => e.preventDefault()}
                            >
                              <ContextMenu.Item
                                disabled={readOnly}
                                className={menuItemClass()}
                                onSelect={() => void onRestoreTrash(item.id)}
                              >
                                Restore
                              </ContextMenu.Item>
                            </ContextMenu.Content>
                          </ContextMenu.Portal>
                        </ContextMenu.Root>
                      ))}
                  </div>
                );
              })}
          </div>
        </div>
      </ScrollArea>
      {projectSlug && (
        <AssetPicker
          open={!!headerPickerPath}
          onOpenChange={(o) => {
            if (!o) setHeaderPickerPath(null);
          }}
          projectSlug={projectSlug}
          onSelect={(img) => {
            if (headerPickerPath && onSetChapterHeaderImage) {
              void onSetChapterHeaderImage(headerPickerPath, img.path);
            }
            setHeaderPickerPath(null);
          }}
        />
      )}
    </div>
  );
}
