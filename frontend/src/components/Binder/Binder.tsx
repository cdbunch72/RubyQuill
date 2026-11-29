import { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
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
import { ChevronDown, ChevronRight, FileText, Folder, Plus } from "lucide-react";
import type { TreeNode } from "@/api/types";
import { AssetPicker } from "@/components/Editor/AssetPicker";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

type NodeKind = "section" | "chapter" | "scene";

export type CreateNodeRequest = {
  kind: NodeKind;
  parentRelpath: string;
  afterId: string | null;
};

export type CreateNodeResult = {
  node: TreeNode;
  parentOrder: string[];
};

type BinderSelection = {
  kind: NodeKind;
  id: string;
  /** Parent folder relpath for this node (manuscript / section / chapter). */
  parentRelpath: string;
  /** Folder path used for rename: own path for folders, parent for scenes. */
  renameRelpath: string;
};

type Props = {
  tree: TreeNode;
  selectedSceneId: string | null;
  readOnly?: boolean;
  projectSlug?: string;
  onSelectScene: (sceneId: string) => void;
  onReorder: (folderRelpath: string, order: string[]) => Promise<void>;
  onRenameNode: (
    kind: NodeKind,
    id: string,
    folderRelpath: string,
    title: string
  ) => Promise<void>;
  onCreateNode: (req: CreateNodeRequest) => Promise<CreateNodeResult>;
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
  onSetHeaderImage,
  onClearHeaderImage,
  disabled,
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
  onSetHeaderImage?: () => void;
  onClearHeaderImage?: () => void;
  disabled?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id, disabled: editing || disabled });

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild disabled={disabled}>
        <div
          ref={setNodeRef}
          style={{
            transform: CSS.Transform.toString(transform),
            transition,
            paddingLeft: 8 + depth * 14,
          }}
          className={cn(
            "group flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-sm",
            selected ? "bg-ink-800 text-paper" : "text-ink-800 hover:bg-ink-100",
            isDragging && "opacity-60"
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
          <span className="shrink-0 opacity-70">{icon}</span>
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

export function Binder({
  tree,
  selectedSceneId,
  readOnly = false,
  projectSlug,
  onSelectScene,
  onReorder,
  onRenameNode,
  onCreateNode,
  onSetChapterHeaderImage,
}: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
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

  // Keep binder selection aligned with the open scene.
  useEffect(() => {
    if (!selectedSceneId) return;
    const parent = findSceneParent(tree, selectedSceneId);
    if (!parent) return;
    setSelection({
      kind: "scene",
      id: selectedSceneId,
      parentRelpath: parent.chapterPath,
      renameRelpath: parent.chapterPath,
    });
  }, [selectedSceneId, tree]);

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

  const handleDragEnd = async (
    event: DragEndEvent,
    parent: TreeNode,
    folderRelpath: string
  ) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const kids = parent.children ?? [];
    const ids = kids.map((k) => k.id);
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(ids, oldIndex, newIndex);
    await onReorder(folderRelpath, next);
  };

  const isEditing = (kind: NodeKind, id: string) =>
    editing?.kind === kind && editing.id === id;

  const isSelected = (kind: NodeKind, id: string) =>
    selection?.kind === kind && selection.id === id;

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
        });
        startRename(
          "chapter",
          node.id,
          `${req.parentRelpath}/${node.id}`,
          node.title
        );
      } else {
        const parts = req.parentRelpath.split("/");
        const sectionId = parts[1];
        const chapterId = parts[2];
        if (sectionId) ensureOpen(sectionId);
        if (chapterId) ensureOpen(chapterId);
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
    void createAndRename({
      kind: selection.kind,
      parentRelpath: selection.parentRelpath,
      afterId: selection.id,
    });
  };

  return (
    <div className="flex h-full flex-col bg-ink-50">
      <div className="border-b border-ink-200 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <p className="font-sans text-xs font-semibold uppercase tracking-wide text-ink-500">
            Binder
          </p>
          <button
            type="button"
            title={
              selection
                ? `New ${selection.kind}`
                : "New section"
            }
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
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelection({
                            kind: "section",
                            id: section.id,
                            parentRelpath: "manuscript",
                            renameRelpath: sectionPath,
                          });
                          if (!sectionEditing) toggle(section.id);
                        } else if (e.key === "F2" && !readOnly) {
                          e.preventDefault();
                          startRename(
                            "section",
                            section.id,
                            sectionPath,
                            section.title
                          );
                        }
                      }}
                    >
                      {isOpen(section.id) ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <Folder className="h-3.5 w-3.5 shrink-0 opacity-70" />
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
                    </ContextMenu.Content>
                  </ContextMenu.Portal>
                </ContextMenu.Root>
                {isOpen(section.id) && (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={(e) =>
                      handleDragEnd(e, section, sectionPath)
                    }
                  >
                    <SortableContext
                      items={(section.children ?? []).map((c) => c.id)}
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
                                icon={<Folder className="h-3.5 w-3.5" />}
                                disabled={readOnly}
                                selected={isSelected("chapter", chapter.id)}
                                onClick={() =>
                                  setSelection({
                                    kind: "chapter",
                                    id: chapter.id,
                                    parentRelpath: sectionPath,
                                    renameRelpath: chapterPath,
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
                                    handleDragEnd(e, chapter, chapterPath)
                                  }
                                >
                                  <SortableContext
                                    items={(chapter.children ?? []).map(
                                      (s) => s.id
                                    )}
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
