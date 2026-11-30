import { useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Heading1,
  Heading2,
  Heading3,
  ImageIcon,
  Indent,
  Italic,
  List,
  ListOrdered,
  Outdent,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Table as TableIcon,
  Underline as UnderlineIcon,
} from "lucide-react";
import type { CustomStyles } from "@/api/types";
import { Button } from "@/components/ui/button";
import { normalizeFontColor } from "@/lib/fontColors";
import { cn } from "@/lib/utils";
import { FontColorPicker } from "./FontColorPicker";
import {
  ORDERED_STYLES,
  UNORDERED_STYLES,
  type ListStyleId,
} from "./extensions/listStyle";

type TabId = "file" | "home" | "lists" | "table" | "insert";

export type FileTabActions = {
  onNew: () => void;
  onOpen: () => void;
  onClose: () => void;
  onSwitch: () => void;
  onSave: () => void;
  onBackup: () => void;
  onRestore: () => void;
  onRename: () => void;
  onDelete: () => void;
  disabled?: boolean;
};

type Props = {
  editor: Editor;
  editable: boolean;
  styles: CustomStyles | undefined;
  onManageStyles: () => void;
  onInsertImage: () => void;
  fileActions?: FileTabActions;
};

const TABS: { id: TabId; label: string }[] = [
  { id: "file", label: "File" },
  { id: "home", label: "Home" },
  { id: "lists", label: "Lists" },
  { id: "table", label: "Table" },
  { id: "insert", label: "Insert" },
];

function ToolBtn({
  title,
  active,
  disabled,
  onClick,
  children,
}: {
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      title={title}
      disabled={disabled}
      className={cn("h-7 w-7", active && "bg-ink-100 text-ink-900")}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function Sep() {
  return <span className="mx-0.5 h-5 w-px bg-ink-200" aria-hidden />;
}

function currentParaStyle(editor: Editor): string {
  return (
    editor.getAttributes("paragraph").rqStyle ||
    editor.getAttributes("heading").rqStyle ||
    editor.getAttributes("blockquote").rqStyle ||
    (editor.isActive("heading", { level: 1 })
      ? "heading_1"
      : editor.isActive("heading", { level: 2 })
        ? "heading_2"
        : editor.isActive("heading", { level: 3 })
          ? "heading_3"
          : editor.isActive("blockquote")
            ? "block_quote"
            : "normal")
  );
}

export function EditorToolbar({
  editor,
  editable,
  styles,
  onManageStyles,
  onInsertImage,
  fileActions,
}: Props) {
  const [tab, setTab] = useState<TabId>("home");

  const editorUi = useEditorState({
    editor,
    selector: ({ editor: ed }) => ({
      bold: ed?.isActive("bold"),
      italic: ed?.isActive("italic"),
      underline: ed?.isActive("underline"),
      strike: ed?.isActive("strike"),
      fontColor: normalizeFontColor(
        ed?.getAttributes("fontColor")?.value
      ),
      bullet: ed?.isActive("bulletList"),
      ordered: ed?.isActive("orderedList"),
      quote: ed?.isActive("blockquote"),
      table: ed?.isActive("table"),
      align: ["left", "center", "right", "justify"].find((a) =>
        ed?.isActive({ textAlign: a })
      ),
      paraStyle: ed ? currentParaStyle(ed) : "normal",
    }),
  });

  const paraOptions = Object.entries(styles?.paragraph || {}).map(
    ([id, s]) => ({ id, name: s.name })
  );
  const charOptions = Object.entries(styles?.character || {}).map(
    ([id, s]) => ({ id, name: s.name })
  );

  const disabled = !editable;
  const inTable = editor.isActive("table");

  return (
    <div className="border-b border-ink-200 bg-ink-50">
      <div className="flex items-center gap-0.5 border-b border-ink-200/80 px-2 pt-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={cn(
              "rounded-t px-2.5 py-1 text-xs font-medium",
              tab === t.id
                ? "bg-paper text-ink-900 shadow-sm"
                : "text-ink-500 hover:text-ink-800"
            )}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-0.5 px-2 py-1">
        {tab === "file" && fileActions && (
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={fileActions.disabled}
              onClick={fileActions.onNew}
            >
              New
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={fileActions.disabled}
              onClick={fileActions.onOpen}
            >
              Open…
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={fileActions.disabled}
              onClick={fileActions.onSwitch}
            >
              Switch…
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={fileActions.disabled}
              onClick={fileActions.onClose}
            >
              Close
            </Button>
            <Sep />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={fileActions.disabled || !editable}
              onClick={fileActions.onSave}
            >
              Save
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={fileActions.disabled}
              onClick={fileActions.onBackup}
            >
              Backup…
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={fileActions.disabled}
              onClick={fileActions.onRestore}
            >
              Restore…
            </Button>
            <Sep />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={fileActions.disabled}
              onClick={fileActions.onRename}
            >
              Rename…
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={fileActions.disabled}
              onClick={fileActions.onDelete}
            >
              Delete…
            </Button>
          </>
        )}
        {tab === "home" && (
          <>
            <select
              className="h-7 max-w-[9rem] rounded border border-ink-200 bg-paper px-1 text-xs"
              disabled={disabled}
              title="Paragraph style"
              value={currentParaStyle(editor)}
              onChange={(e) =>
                editor.chain().focus().setParagraphStyle(e.target.value).run()
              }
            >
              {paraOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <select
              className="h-7 max-w-[8rem] rounded border border-ink-200 bg-paper px-1 text-xs"
              disabled={disabled}
              title="Character style"
              defaultValue=""
              onChange={(e) => {
                const v = e.target.value;
                if (!v) {
                  editor.chain().focus().unsetCharacterStyle().run();
                } else {
                  editor.chain().focus().setCharacterStyle(v).run();
                }
                e.target.value = "";
              }}
            >
              <option value="">Char style…</option>
              {charOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
              <option value="">Clear char style</option>
            </select>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              onClick={onManageStyles}
            >
              Manage…
            </Button>
            <Sep />
            <ToolBtn
              title="Bold"
              disabled={disabled}
              active={editor.isActive("bold")}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <Bold className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Italic"
              disabled={disabled}
              active={editor.isActive("italic")}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <Italic className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Underline"
              disabled={disabled}
              active={editor.isActive("underline")}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Strike"
              disabled={disabled}
              active={editor.isActive("strike")}
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              <Strikethrough className="h-3.5 w-3.5" />
            </ToolBtn>
            <FontColorPicker
              disabled={disabled}
              value={editorUi?.fontColor ?? null}
              onChange={(v) => {
                if (v) editor.chain().focus().setFontColor(v).run();
                else editor.chain().focus().unsetFontColor().run();
              }}
            />
            <ToolBtn
              title="Clear formatting"
              disabled={disabled}
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .unsetFontColor()
                  .unsetAllMarks()
                  .clearNodes()
                  .run()
              }
            >
              <RemoveFormatting className="h-3.5 w-3.5" />
            </ToolBtn>
            <Sep />
            <ToolBtn
              title="Align left"
              disabled={disabled}
              active={editor.isActive({ textAlign: "left" })}
              onClick={() => editor.chain().focus().setTextAlign("left").run()}
            >
              <AlignLeft className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Align center"
              disabled={disabled}
              active={editor.isActive({ textAlign: "center" })}
              onClick={() =>
                editor.chain().focus().setTextAlign("center").run()
              }
            >
              <AlignCenter className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Align right"
              disabled={disabled}
              active={editor.isActive({ textAlign: "right" })}
              onClick={() => editor.chain().focus().setTextAlign("right").run()}
            >
              <AlignRight className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Justify"
              disabled={disabled}
              active={editor.isActive({ textAlign: "justify" })}
              onClick={() =>
                editor.chain().focus().setTextAlign("justify").run()
              }
            >
              <AlignJustify className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Indent"
              disabled={disabled}
              onClick={() =>
                editor.chain().focus().sinkListItem("listItem").run() ||
                editor.commands.focus()
              }
            >
              <Indent className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Outdent"
              disabled={disabled}
              onClick={() =>
                editor.chain().focus().liftListItem("listItem").run()
              }
            >
              <Outdent className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Block quote"
              disabled={disabled}
              active={editor.isActive("blockquote")}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
            >
              <Quote className="h-3.5 w-3.5" />
            </ToolBtn>
          </>
        )}

        {tab === "lists" && (
          <>
            <ToolBtn
              title="Bullet list"
              disabled={disabled}
              active={editor.isActive("bulletList")}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
              <List className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Ordered list"
              disabled={disabled}
              active={editor.isActive("orderedList")}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered className="h-3.5 w-3.5" />
            </ToolBtn>
            <select
              className="h-7 max-w-[7.5rem] rounded border border-ink-200 bg-paper px-1 text-xs"
              disabled={disabled}
              title="List style"
              defaultValue=""
              onChange={(e) => {
                const v = e.target.value as ListStyleId;
                if (v) editor.chain().focus().setListStyle(v).run();
                e.target.value = "";
              }}
            >
              <option value="">List style…</option>
              <optgroup label="Unordered">
                {UNORDERED_STYLES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Ordered">
                {ORDERED_STYLES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </optgroup>
            </select>
            <ToolBtn
              title="Increase nest"
              disabled={disabled}
              onClick={() =>
                editor.chain().focus().sinkListItem("listItem").run()
              }
            >
              <Indent className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Decrease nest"
              disabled={disabled}
              onClick={() =>
                editor.chain().focus().liftListItem("listItem").run()
              }
            >
              <Outdent className="h-3.5 w-3.5" />
            </ToolBtn>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              title="Restart numbering"
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .updateAttributes("orderedList", { start: 1 })
                  .run()
              }
            >
              Restart #
            </Button>
          </>
        )}

        {tab === "table" && (
          <>
            <ToolBtn
              title="Insert table"
              disabled={disabled}
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                  .run()
              }
            >
              <TableIcon className="h-3.5 w-3.5" />
            </ToolBtn>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5 text-[11px]"
              disabled={disabled || !inTable}
              onClick={() => editor.chain().focus().addRowAfter().run()}
            >
              +Row
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5 text-[11px]"
              disabled={disabled || !inTable}
              onClick={() => editor.chain().focus().deleteRow().run()}
            >
              −Row
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5 text-[11px]"
              disabled={disabled || !inTable}
              onClick={() => editor.chain().focus().addColumnAfter().run()}
            >
              +Col
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5 text-[11px]"
              disabled={disabled || !inTable}
              onClick={() => editor.chain().focus().deleteColumn().run()}
            >
              −Col
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5 text-[11px]"
              disabled={disabled || !inTable}
              onClick={() => editor.chain().focus().toggleHeaderRow().run()}
            >
              Header
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5 text-[11px]"
              disabled={disabled || !inTable}
              onClick={() => editor.chain().focus().deleteTable().run()}
            >
              Del table
            </Button>
          </>
        )}

        {tab === "insert" && (
          <>
            <ToolBtn
              title="Insert image"
              disabled={disabled}
              onClick={onInsertImage}
            >
              <ImageIcon className="h-3.5 w-3.5" />
            </ToolBtn>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              onClick={() =>
                editor.chain().focus().insertSceneBreak("minor").run()
              }
            >
              Break
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              onClick={() => {
                const prompted = window.prompt("Footnote text", "");
                const content = prompted ?? "";
                const hasCmd = typeof (editor.commands as { insertFootnote?: unknown }).insertFootnote === "function";
                const extNames = editor.extensionManager.extensions.map((e) => e.name);
                // #region agent log
                fetch('http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'fb5708'},body:JSON.stringify({sessionId:'fb5708',runId:'post-fix',hypothesisId:'A',location:'EditorToolbar.tsx:Note',message:'Note button clicked',data:{promptCancelled:prompted===null,contentLen:content.length,editable:editor.isEditable,selection:editor.state.selection.from,hasCmd,hasFootnoteExt:extNames.includes('footnote'),schemaHasFootnote:!!editor.schema.nodes.footnote,hasRandomUUID:typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function',host:location.hostname},timestamp:Date.now()})}).catch(()=>{});
                // #endregion
                try {
                  const ok = editor.chain().focus().insertFootnote(content).run();
                  // #region agent log
                  fetch('http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'fb5708'},body:JSON.stringify({sessionId:'fb5708',runId:'post-fix',hypothesisId:'A',location:'EditorToolbar.tsx:Note:after',message:'Note insert chain result',data:{ok,htmlHasFootnote:editor.getHTML().includes('data-rq-footnote-id'),domFootnotes:document.querySelectorAll('.rq-footnote').length},timestamp:Date.now()})}).catch(()=>{});
                  // #endregion
                } catch (err) {
                  // #region agent log
                  fetch('http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'fb5708'},body:JSON.stringify({sessionId:'fb5708',runId:'post-fix',hypothesisId:'A',location:'EditorToolbar.tsx:Note:throw',message:'Note insert threw',data:{err:String(err),stack:(err as Error)?.stack?.slice(0,800)},timestamp:Date.now()})}).catch(()=>{});
                  // #endregion
                }
              }}
            >
              Note
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              onClick={() => {
                const note = window.prompt("Comment note", "note") ?? "note";
                editor.chain().focus().setComment(note).run();
              }}
            >
              Comment
            </Button>
            <Sep />
            <ToolBtn
              title="Heading 1"
              disabled={disabled}
              active={editor.isActive("heading", { level: 1 })}
              onClick={() =>
                editor.chain().focus().setParagraphStyle("heading_1").run()
              }
            >
              <Heading1 className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Heading 2"
              disabled={disabled}
              active={editor.isActive("heading", { level: 2 })}
              onClick={() =>
                editor.chain().focus().setParagraphStyle("heading_2").run()
              }
            >
              <Heading2 className="h-3.5 w-3.5" />
            </ToolBtn>
            <ToolBtn
              title="Heading 3"
              disabled={disabled}
              active={editor.isActive("heading", { level: 3 })}
              onClick={() =>
                editor.chain().focus().setParagraphStyle("heading_3").run()
              }
            >
              <Heading3 className="h-3.5 w-3.5" />
            </ToolBtn>
          </>
        )}
      </div>
    </div>
  );
}
