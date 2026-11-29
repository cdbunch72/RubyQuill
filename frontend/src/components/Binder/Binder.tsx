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
import { ChevronDown, ChevronRight, FileText, Folder } from "lucide-react";
import type { TreeNode } from "@/api/types";
import { AssetPicker } from "@/components/Editor/AssetPicker";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

type NodeKind = "section" | "chapter" | "scene";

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

export function Binder({
  tree,
  selectedSceneId,
  readOnly = false,
  projectSlug,
  onSelectScene,
  onReorder,
  onRenameNode,
  onSetChapterHeaderImage,
}: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<Editing | null>(null);
  const [headerPickerPath, setHeaderPickerPath] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const isOpen = (id: string, fallback = true) =>
    open[id] === undefined ? fallback : open[id];

  const toggle = (id: string) =>
    setOpen((prev) => ({ ...prev, [id]: !isOpen(id) }));

  const sections = useMemo(
    () => (tree.children ?? []).filter((n) => n.type === "section"),
    [tree]
  );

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

  return (
    <div className="flex h-full flex-col bg-ink-50">
      <div className="border-b border-ink-200 px-3 py-2">
        <p className="font-sans text-xs font-semibold uppercase tracking-wide text-ink-500">
          Binder
        </p>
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
                      className="flex w-full cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-left text-sm font-medium text-ink-800 hover:bg-ink-100"
                      style={{ paddingLeft: 8 }}
                      onClick={() => {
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
                                            selectedSceneId === scene.id
                                          }
                                          onClick={() =>
                                            onSelectScene(scene.id)
                                          }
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
