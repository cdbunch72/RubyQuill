import { Node, mergeAttributes } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    footnote: {
      insertFootnote: (content?: string) => ReturnType;
    };
  }
}

function newId() {
  return crypto.randomUUID();
}

export const Footnote = Node.create({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-rq-footnote-id"),
        renderHTML: (attrs) => ({ "data-rq-footnote-id": attrs.id }),
      },
      content: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-rq-content") || "",
        renderHTML: (attrs) => ({ "data-rq-content": attrs.content }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "sup[data-rq-footnote-id]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "sup",
      mergeAttributes(HTMLAttributes, {
        class: "rq-footnote",
        title: HTMLAttributes["data-rq-content"] || "",
      }),
      "*",
    ];
  },

  addCommands() {
    return {
      insertFootnote:
        (content = "") =>
        ({ commands, editor }) => {
          const id = newId();
          const ok = commands.insertContent({
            type: this.name,
            attrs: { id, content },
          });
          // #region agent log
          fetch('http://localhost:7500/ingest/ebec3013-9146-4db4-b3dc-f37ea8ddfbcf',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'fb5708'},body:JSON.stringify({sessionId:'fb5708',runId:'pre-fix',hypothesisId:'A',location:'footnote.ts:insertFootnote',message:'insertFootnote command result',data:{ok,id,contentLen:(content||'').length,htmlHasFootnote:editor.getHTML().includes('data-rq-footnote-id'),htmlSnippet:editor.getHTML().slice(0,500),jsonTypes:JSON.stringify(editor.getJSON())},timestamp:Date.now()})}).catch(()=>{});
          // #endregion
          return ok;
        },
    };
  },
});
