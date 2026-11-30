import { Mark, mergeAttributes } from "@tiptap/core";
import {
  isNamedFontColor,
  normalizeFontColor,
  type FontColorValue,
} from "@/lib/fontColors";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    fontColor: {
      setFontColor: (value: FontColorValue) => ReturnType;
      unsetFontColor: () => ReturnType;
    };
  }
}

function parseColorFromElement(element: HTMLElement): string | null {
  const attr = element.getAttribute("data-rq-color");
  if (attr && isNamedFontColor(attr)) return attr;
  const styleColor = element.style?.color;
  if (styleColor) return normalizeFontColor(styleColor);
  if (attr === "custom") return normalizeFontColor(styleColor);
  return null;
}

export const FontColor = Mark.create({
  name: "fontColor",
  // Above Bold/Italic (100) so color wraps formatting marks in HTML.
  priority: 1000,

  addAttributes() {
    return {
      value: {
        default: null as string | null,
        parseHTML: (element) => parseColorFromElement(element as HTMLElement),
        renderHTML: (attributes) => {
          const value = normalizeFontColor(attributes.value);
          if (!value) return {};
          if (isNamedFontColor(value)) {
            return { "data-rq-color": value };
          }
          return {
            "data-rq-color": "custom",
            style: `color: ${value}`,
          };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-rq-color]",
        getAttrs: (el) => {
          if (!(el instanceof HTMLElement)) return false;
          const value = parseColorFromElement(el);
          return value ? { value } : false;
        },
      },
      {
        style: "color",
        getAttrs: (value) => {
          if (typeof value !== "string") return false;
          const normalized = normalizeFontColor(value);
          return normalized ? { value: normalized } : false;
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, { class: "rq-font-color" }),
      0,
    ];
  },

  addCommands() {
    return {
      setFontColor:
        (value: FontColorValue) =>
        ({ commands }) => {
          const normalized = normalizeFontColor(value);
          if (!normalized) return commands.unsetMark(this.name);
          return commands.setMark(this.name, { value: normalized });
        },
      unsetFontColor:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});
