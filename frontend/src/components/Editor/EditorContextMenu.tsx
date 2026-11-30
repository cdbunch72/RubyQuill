import { useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import * as ContextMenu from "@radix-ui/react-context-menu";
import { api } from "@/api/client";
import type { LoreCategory } from "@/api/types";
import { cn } from "@/lib/utils";

type Props = {
  editor: Editor;
  editable: boolean;
  projectSlug?: string;
  onLoreCreated?: () => void;
  onInsertImage?: () => void;
  children: ReactNode;
};

function wordAtSelection(editor: Editor): string {
  const { from, to, empty } = editor.state.selection;
  if (!empty) {
    return editor.state.doc.textBetween(from, to, " ").trim();
  }
  const $from = editor.state.selection.$from;
  const parent = $from.parent;
  const offset = $from.parentOffset;
  const text = parent.textContent;
  let start = offset;
  let end = offset;
  while (start > 0 && /[A-Za-z'-]/.test(text[start - 1]!)) start -= 1;
  while (end < text.length && /[A-Za-z'-]/.test(text[end]!)) end += 1;
  return text.slice(start, end).trim();
}

export function EditorContextMenu({
  editor,
  editable,
  projectSlug,
  onLoreCreated,
  onInsertImage,
  children,
}: Props) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [activeWord, setActiveWord] = useState("");
  const [misspelled, setMisspelled] = useState(false);

  const item = (
    label: string,
    action: () => void,
    disabled = false
  ) => (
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

  const replaceWord = (replacement: string) => {
    const { empty } = editor.state.selection;
    if (!empty) {
      editor.chain().focus().insertContent(replacement).run();
      return;
    }
    const $from = editor.state.selection.$from;
    const parentStart = $from.start();
    const text = $from.parent.textContent;
    const offset = $from.parentOffset;
    let start = offset;
    let end = offset;
    while (start > 0 && /[A-Za-z'-]/.test(text[start - 1]!)) start -= 1;
    while (end < text.length && /[A-Za-z'-]/.test(text[end]!)) end += 1;
    editor
      .chain()
      .focus()
      .insertContentAt(
        { from: parentStart + start, to: parentStart + end },
        replacement
      )
      .run();
  };

  const onOpenChange = (open: boolean) => {
    if (!open || !projectSlug) {
      setSuggestions([]);
      setActiveWord("");
      setMisspelled(false);
      return;
    }
    const word = wordAtSelection(editor);
    setActiveWord(word);
    if (!word) {
      setSuggestions([]);
      setMisspelled(false);
      return;
    }
    void api
      .spellcheck(projectSlug, [word.replace(/['’]s$/i, "")])
      .then((res) => {
        const hit = res.misspelled[0];
        if (hit) {
          setMisspelled(true);
          setSuggestions(hit.suggestions);
        } else {
          setMisspelled(false);
          setSuggestions([]);
        }
      })
      .catch(() => {
        setMisspelled(false);
        setSuggestions([]);
      });
  };

  return (
    <ContextMenu.Root onOpenChange={onOpenChange}>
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
          {misspelled &&
            suggestions.map((s) =>
              item(s, () => replaceWord(s), !editable)
            )}
          {misspelled && activeWord && projectSlug && (
            <>
              {item(
                `Add “${activeWord}” to Dictionary`,
                () => {
                  void api
                    .addToDictionary(
                      projectSlug,
                      activeWord.replace(/['’]s$/i, "")
                    )
                    .catch(console.error);
                },
                !editable
              )}
              <ContextMenu.Separator className="my-1 h-px bg-ink-200" />
            </>
          )}
          {item(
            "Create Lore Card from Selection",
            () => {
              if (!projectSlug) return;
              const name = editor.state.doc
                .textBetween(
                  editor.state.selection.from,
                  editor.state.selection.to,
                  " "
                )
                .trim();
              if (!name) return;
              const raw =
                window.prompt(
                  "Category (character | location | lore)",
                  "character"
                ) ?? "character";
              const category = (
                ["character", "location", "lore"].includes(raw)
                  ? raw
                  : "character"
              ) as LoreCategory;
              void api
                .createLore(projectSlug, { category, name })
                .then(() => onLoreCreated?.())
                .catch(console.error);
            },
            !editable || !projectSlug
          )}
          <ContextMenu.Separator className="my-1 h-px bg-ink-200" />
          {item("Insert Scene Break", () =>
            editor.chain().focus().insertSceneBreak("minor").run()
          )}
          {item("Insert Major Break", () =>
            editor.chain().focus().insertSceneBreak("major").run()
          )}
          {item("Insert Footnote", () => {
            const prompted = window.prompt("Footnote text", "");
            const content = prompted ?? "";
            // #region agent log
            fetch('http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'fb5708'},body:JSON.stringify({sessionId:'fb5708',runId:'pre-fix',hypothesisId:'D',location:'EditorContextMenu.tsx:InsertFootnote',message:'Context menu Insert Footnote',data:{promptCancelled:prompted===null,contentLen:content.length,selection:editor.state.selection.from},timestamp:Date.now()})}).catch(()=>{});
            // #endregion
            const ok = editor.chain().focus().insertFootnote(content).run();
            // #region agent log
            fetch('http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'fb5708'},body:JSON.stringify({sessionId:'fb5708',runId:'pre-fix',hypothesisId:'A',location:'EditorContextMenu.tsx:after',message:'Context menu insert result',data:{ok,htmlHasFootnote:editor.getHTML().includes('data-rq-footnote-id'),domFootnotes:document.querySelectorAll('.rq-footnote').length},timestamp:Date.now()})}).catch(()=>{});
            // #endregion
          })}
          {item("Mark as Comment", () => {
            const note = window.prompt("Comment note", "note") ?? "note";
            editor.chain().focus().setComment(note).run();
          })}
          {item("Remove Comment", () =>
            editor.chain().focus().unsetComment().run()
          )}
          {item("Insert Image…", () => onInsertImage?.(), !onInsertImage)}
          {item("Insert Table", () =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run()
          )}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
