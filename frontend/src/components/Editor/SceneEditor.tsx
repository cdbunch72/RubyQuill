import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import Typography from "@tiptap/extension-typography";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import {
  Table,
  TableRow,
  TableCell,
  TableHeader,
} from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import type { CustomStyles, LoreCard, ProjectFont } from "@/api/types";
import { encodeSlug } from "@/api/client";
import { projectFontFaceCss } from "@/fonts/core";
import { SceneBreak } from "./extensions/sceneBreak";
import { Footnote } from "./extensions/footnote";
import { Comment } from "./extensions/comment";
import {
  LoreHighlight,
  refreshLoreHighlight,
} from "./extensions/loreHighlight";
import { ParagraphStyle } from "./extensions/paragraphStyle";
import { CharacterStyle } from "./extensions/characterStyle";
import { FontColor } from "./extensions/fontColor";
import { ListStyle } from "./extensions/listStyle";
import { Figure } from "./extensions/figure";
import { FontColorPicker } from "./FontColorPicker";
import {
  normalizeFontColor,
  type FontColorValue,
} from "@/lib/fontColors";
import { EditorContextMenu } from "./EditorContextMenu";
import { LoreHoverOverlay } from "./LoreHoverOverlay";
import { EditorToolbar, type FileTabActions } from "./EditorToolbar";
import { ManageStylesDialog } from "./ManageStylesDialog";
import { AssetPicker } from "./AssetPicker";
import { buildStylesheet } from "./styleCss";
import { replayWalSteps } from "@/lib/walReplay";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type Props = {
  html: string;
  editable: boolean;
  loreCards?: LoreCard[];
  projectSlug?: string;
  customStyles?: CustomStyles;
  projectFonts?: ProjectFont[];
  recoverySteps?: unknown[];
  fileActions?: FileTabActions;
  onStylesChange?: (styles: CustomStyles, fonts: ProjectFont[]) => void;
  onHtmlChange: (html: string) => void;
  onRecoveryApplied?: () => void;
  onSteps: (steps: unknown[]) => void;
  onSave: (opts?: { gitCommit?: boolean }) => void;
  onLoreCreated?: () => void;
};

export function SceneEditor({
  html,
  editable,
  loreCards = [],
  projectSlug,
  customStyles,
  projectFonts = [],
  recoverySteps = [],
  fileActions,
  onStylesChange,
  onHtmlChange,
  onRecoveryApplied,
  onSteps,
  onSave,
  onLoreCreated,
}: Props) {
  const applyingExternal = useRef(false);
  const lastHtml = useRef(html);
  const pendingRecovery = useRef<unknown[]>(recoverySteps);
  const [manageOpen, setManageOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [styles, setStyles] = useState<CustomStyles | undefined>(customStyles);
  const [fonts, setFonts] = useState<ProjectFont[]>(projectFonts);

  useEffect(() => {
    pendingRecovery.current = recoverySteps;
  }, [recoverySteps]);

  useEffect(() => {
    setStyles(customStyles);
  }, [customStyles]);

  useEffect(() => {
    setFonts(projectFonts);
  }, [projectFonts]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Typography,
      Underline,
      TextAlign.configure({
        types: ["heading", "paragraph", "blockquote"],
      }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({
        placeholder: "Begin the scene…",
      }),
      SceneBreak,
      Footnote,
      Comment,
      LoreHighlight,
      ParagraphStyle,
      CharacterStyle,
      FontColor,
      ListStyle,
      Figure,
    ],
    content: html || "<p></p>",
    editable,
    editorProps: {
      attributes: {
        class: cn(
          "prose-editor min-h-[60vh] max-w-none px-8 py-6 outline-none",
          "font-prose text-[1.125rem] leading-[1.75]",
          "bg-[var(--rq-page-bg)] text-[var(--rq-page-fg)]"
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
      // #region agent log
      if (next.includes("data-rq-footnote") || JSON.stringify(steps).includes("footnote")) {
        fetch('http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'fb5708'},body:JSON.stringify({sessionId:'fb5708',runId:'pre-fix',hypothesisId:'C',location:'SceneEditor.tsx:onTransaction',message:'docChanged with footnote signal',data:{htmlHasFootnote:next.includes('data-rq-footnote-id'),stepTypes:steps.map((s:unknown)=>((s as {stepType?:string}).stepType||(s as {slice?:unknown}).slice?'replace':'other')),htmlSnippet:next.slice(0,400)},timestamp:Date.now()})}).catch(()=>{});
      }
      // #endregion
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
    const hasRecovery = (pendingRecovery.current?.length ?? 0) > 0;
    if (html === lastHtml.current && !hasRecovery) return;
    // #region agent log
    fetch('http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'fb5708'},body:JSON.stringify({sessionId:'fb5708',runId:'pre-fix',hypothesisId:'B',location:'SceneEditor.tsx:setContentEffect',message:'external setContent about to run',data:{hasRecovery,htmlEqLast:html===lastHtml.current,propHtmlHasFootnote:(html||'').includes('data-rq-footnote-id'),lastHtmlHasFootnote:(lastHtml.current||'').includes('data-rq-footnote-id'),editorHtmlHasFootnote:editor.getHTML().includes('data-rq-footnote-id'),propSnippet:(html||'').slice(0,300)},timestamp:Date.now()})}).catch(()=>{});
    // #endregion
    applyingExternal.current = true;
    editor.commands.setContent(html || "<p></p>", { emitUpdate: false });
    if (hasRecovery) {
      const steps = pendingRecovery.current;
      pendingRecovery.current = [];
      replayWalSteps(editor, steps);
      const next = editor.getHTML();
      lastHtml.current = next;
      onHtmlChange(next);
      onRecoveryApplied?.();
    } else {
      lastHtml.current = html;
    }
    applyingExternal.current = false;
    // #region agent log
    fetch('http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'fb5708'},body:JSON.stringify({sessionId:'fb5708',runId:'pre-fix',hypothesisId:'B',location:'SceneEditor.tsx:setContentEffect:after',message:'external setContent finished',data:{afterHtmlHasFootnote:editor.getHTML().includes('data-rq-footnote-id'),domFootnotes:typeof document!=='undefined'?document.querySelectorAll('.rq-footnote').length:-1},timestamp:Date.now()})}).catch(()=>{});
    // #endregion
  }, [editor, html, onHtmlChange, onRecoveryApplied]);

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

  const styleCss = useMemo(() => buildStylesheet(styles), [styles]);
  const projectFontCss = useMemo(() => {
    if (!projectSlug || !fonts.length) return "";
    return projectFontFaceCss(encodeSlug(projectSlug), fonts);
  }, [projectSlug, fonts]);

  if (!editor) return null;

  return (
    <EditorContextMenu
      editor={editor}
      editable={editable}
      projectSlug={projectSlug}
      onLoreCreated={onLoreCreated}
      onInsertImage={() => setPickerOpen(true)}
    >
      <div className="flex h-full flex-col bg-paper">
        <style>{styleCss}</style>
        {projectFontCss ? <style>{projectFontCss}</style> : null}
        {projectSlug && (
          <EditorToolbar
            editor={editor}
            editable={editable}
            styles={styles}
            fileActions={fileActions}
            onManageStyles={() => setManageOpen(true)}
            onInsertImage={() => setPickerOpen(true)}
          />
        )}
        <div className="relative min-h-0 flex-1 overflow-y-auto bg-[var(--rq-page-bg)]">
          {editor && (
            <BubbleMenu
              editor={editor}
              options={{ placement: "top" }}
              className="flex gap-0.5 rounded-md border border-ink-200 bg-paper p-0.5 shadow-md"
            >
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={() => editor.chain().focus().toggleBold().run()}
              >
                B
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs italic"
                onClick={() => editor.chain().focus().toggleItalic().run()}
              >
                I
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs underline"
                onClick={() => editor.chain().focus().toggleUnderline().run()}
              >
                U
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs line-through"
                onClick={() => editor.chain().focus().toggleStrike().run()}
              >
                S
              </Button>
              <FontColorPicker
                value={
                  (normalizeFontColor(
                    editor.getAttributes("fontColor").value
                  ) as FontColorValue | null) ?? null
                }
                onChange={(v) => {
                  if (v) editor.chain().focus().setFontColor(v).run();
                  else editor.chain().focus().unsetFontColor().run();
                }}
              />
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={() =>
                  editor
                    .chain()
                    .focus()
                    .unsetFontColor()
                    .unsetAllMarks()
                    .run()
                }
              >
                Clear
              </Button>
            </BubbleMenu>
          )}
          <EditorContent editor={editor} />
          <LoreHoverOverlay editor={editor} cards={loreCards} />
        </div>
        {projectSlug && (
          <>
            <ManageStylesDialog
              open={manageOpen}
              onOpenChange={setManageOpen}
              projectSlug={projectSlug}
              styles={
                styles || { paragraph: {}, character: {} }
              }
              projectFonts={fonts}
              onSaved={(s, f) => {
                setStyles(s);
                setFonts(f);
                onStylesChange?.(s, f);
              }}
            />
            <AssetPicker
              open={pickerOpen}
              onOpenChange={setPickerOpen}
              projectSlug={projectSlug}
              onSelect={(img) => {
                const src = img.url;
                editor
                  .chain()
                  .focus()
                  .insertFigure({
                    src,
                    alt: img.name,
                    caption: "",
                    align: "left",
                  })
                  .run();
              }}
            />
          </>
        )}
      </div>
    </EditorContextMenu>
  );
}
