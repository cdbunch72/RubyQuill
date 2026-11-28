import { useMemo, useState } from "react";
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
import { ChevronDown, ChevronRight, FileText, Folder } from "lucide-react";
import type { TreeNode } from "@/api/types";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

type Props = {
  tree: TreeNode;
  selectedSceneId: string | null;
  onSelectScene: (sceneId: string) => void;
  onReorder: (folderRelpath: string, order: string[]) => Promise<void>;
};

function SortableRow({
  id,
  depth,
  label,
  icon,
  selected,
  onClick,
  trailing,
}: {
  id: string;
  depth: number;
  label: string;
  icon: React.ReactNode;
  selected?: boolean;
  onClick?: () => void;
  trailing?: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id });

  return (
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
      onClick={onClick}
      {...attributes}
      {...listeners}
    >
      {trailing}
      <span className="shrink-0 opacity-70">{icon}</span>
      <span className="truncate">{label}</span>
    </div>
  );
}

export function Binder({
  tree,
  selectedSceneId,
  onSelectScene,
  onReorder,
}: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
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
            return (
              <div key={section.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-1 rounded-md px-2 py-1 text-left text-sm font-medium text-ink-800 hover:bg-ink-100"
                  style={{ paddingLeft: 8 }}
                  onClick={() => toggle(section.id)}
                >
                  {isOpen(section.id) ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  <Folder className="h-3.5 w-3.5 opacity-70" />
                  <span className="truncate">{section.title}</span>
                </button>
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
                                icon={<Folder className="h-3.5 w-3.5" />}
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
                                          icon={
                                            <FileText className="h-3.5 w-3.5" />
                                          }
                                          selected={
                                            selectedSceneId === scene.id
                                          }
                                          onClick={() =>
                                            onSelectScene(scene.id)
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
    </div>
  );
}
