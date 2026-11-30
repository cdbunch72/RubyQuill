import { Node, mergeAttributes } from "@tiptap/core";
import { uuidLike } from "@/lib/session";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    footnote: {
      insertFootnote: (content?: string) => ReturnType;
    };
  }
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
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { id: uuidLike(), content },
          }),
    };
  },
});
