import type { ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import * as ContextMenu from "@radix-ui/react-context-menu";
import { cn } from "@/lib/utils";

type Props = {
  editor: Editor;
  editable: boolean;
  children: ReactNode;
};

export function EditorContextMenu({ editor, editable, children }: Props) {
  const item = (label: string, action: () => void, disabled = false) => (
    <ContextMenu.Item
      disabled={disabled || !editable}
      onSelect={action}
      className={cn(
        "relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none",
        "data-[highlighted]:bg-ink-100 data-[disabled]:pointer-events-none data-[disabled]:opacity-40"
      )}
    >
      {label}
    </ContextMenu.Item>
  );

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div className="h-full">{children}</div>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          className="z-50 min-w-[12rem] rounded-md border border-ink-200 bg-paper p-1 shadow-md"
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          {item("Cut", () => document.execCommand("cut"))}
          {item("Copy", () => document.execCommand("copy"), false)}
          {item("Paste", () => document.execCommand("paste"))}
          <ContextMenu.Separator className="my-1 h-px bg-ink-200" />
          {item("Insert Scene Break", () =>
            editor.chain().focus().insertSceneBreak("minor").run()
          )}
          {item("Insert Major Break", () =>
            editor.chain().focus().insertSceneBreak("major").run()
          )}
          {item("Insert Footnote", () => {
            const content = window.prompt("Footnote text", "") ?? "";
            editor.chain().focus().insertFootnote(content).run();
          })}
          {item("Mark as Comment", () => {
            const note = window.prompt("Comment note", "note") ?? "note";
            editor.chain().focus().setComment(note).run();
          })}
          {item("Remove Comment", () =>
            editor.chain().focus().unsetComment().run()
          )}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
