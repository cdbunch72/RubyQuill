import { useEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Typography from "@tiptap/extension-typography";
import { Placeholder } from "@tiptap/extensions";
import type { LoreCard } from "@/api/types";
import { SceneBreak } from "./extensions/sceneBreak";
import { Footnote } from "./extensions/footnote";
import { Comment } from "./extensions/comment";
import {
  LoreHighlight,
  refreshLoreHighlight,
} from "./extensions/loreHighlight";
import { EditorContextMenu } from "./EditorContextMenu";
import { LoreHoverOverlay } from "./LoreHoverOverlay";
import { cn } from "@/lib/utils";

type Props = {
  html: string;
  editable: boolean;
  loreCards?: LoreCard[];
  projectSlug?: string;
  onHtmlChange: (html: string) => void;
  onSteps: (steps: unknown[]) => void;
  onSave: (opts?: { gitCommit?: boolean }) => void;
  onLoreCreated?: () => void;
};

export function SceneEditor({
  html,
  editable,
  loreCards = [],
  projectSlug,
  onHtmlChange,
  onSteps,
  onSave,
  onLoreCreated,
}: Props) {
  const applyingExternal = useRef(false);
  const lastHtml = useRef(html);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Typography,
      Placeholder.configure({
        placeholder: "Begin the scene…",
      }),
      SceneBreak,
      Footnote,
      Comment,
      LoreHighlight,
    ],
    content: html || "<p></p>",
    editable,
    editorProps: {
      attributes: {
        class: cn(
          "prose-editor min-h-[60vh] max-w-none px-8 py-6 outline-none",
          "font-prose text-[1.125rem] leading-[1.75] text-ink-900"
        ),
      },
      handleDOMEvents: {
        contextmenu: (_view, event) => {
          event.preventDefault();
          return true;
        },
      },
    },
    onTransaction: ({ editor: ed, transaction }) => {
      if (applyingExternal.current) return;
      if (!transaction.docChanged) return;
      const steps = transaction.steps.map((s) => s.toJSON());
      if (steps.length) onSteps(steps);
      const next = ed.getHTML();
      lastHtml.current = next;
      onHtmlChange(next);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(editable);
  }, [editor, editable]);

  useEffect(() => {
    if (!editor) return;
    if (html === lastHtml.current) return;
    applyingExternal.current = true;
    editor.commands.setContent(html || "<p></p>", { emitUpdate: false });
    lastHtml.current = html;
    applyingExternal.current = false;
  }, [editor, html]);

  useEffect(() => {
    if (!editor) return;
    refreshLoreHighlight(editor, loreCards);
  }, [editor, loreCards]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (editable) onSave({ gitCommit: true });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editable, onSave]);

  if (!editor) return null;

  return (
    <EditorContextMenu
      editor={editor}
      editable={editable}
      projectSlug={projectSlug}
      onLoreCreated={onLoreCreated}
    >
      <div className="relative h-full overflow-y-auto bg-paper">
        <EditorContent editor={editor} />
        <LoreHoverOverlay editor={editor} cards={loreCards} />
      </div>
    </EditorContextMenu>
  );
}
