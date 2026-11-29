/** Semantic font-color tokens (theme-remapped via --rq-fg-*). */

export const NAMED_FONT_COLORS = [
  "red",
  "green",
  "blue",
  "yellow",
  "orange",
  "purple",
  "brown",
  "grey",
] as const;

export type NamedFontColor = (typeof NAMED_FONT_COLORS)[number];

export type FontColorValue = NamedFontColor | string; // named or #rrggbb

export const NAMED_FONT_COLOR_LABELS: Record<NamedFontColor, string> = {
  red: "Red",
  green: "Green",
  blue: "Blue",
  yellow: "Yellow",
  orange: "Orange",
  purple: "Purple",
  brown: "Brown",
  grey: "Grey",
};

const HEX_RE = /^#([0-9a-fA-F]{6})$/;

export function isNamedFontColor(v: unknown): v is NamedFontColor {
  return (
    typeof v === "string" &&
    (NAMED_FONT_COLORS as readonly string[]).includes(v)
  );
}

export function isCustomHex(v: unknown): v is string {
  return typeof v === "string" && HEX_RE.test(v);
}

/** Normalize color input to a named token, #rrggbb, or null. */
export function normalizeFontColor(v: unknown): FontColorValue | null {
  if (v == null || v === "" || v === "default") return null;
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  if (isNamedFontColor(trimmed)) return trimmed;
  if (trimmed.startsWith("#")) {
    const hex = trimmed.length === 4
      ? `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`
      : trimmed;
    return isCustomHex(hex) ? hex.toLowerCase() : null;
  }
  // rgb(r,g,b) from style parsing
  const rgb = trimmed.match(
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i
  );
  if (rgb) {
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, Number(n)))
        .toString(16)
        .padStart(2, "0");
    return `#${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`;
  }
  return null;
}

export function fontColorCssVar(token: NamedFontColor): string {
  return `var(--rq-fg-${token})`;
}

/** Swatch preview color for the picker button (uses CSS var for named). */
export function fontColorSwatchStyle(value: FontColorValue | null): {
  background: string;
} {
  if (!value) return { background: "var(--rq-page-fg)" };
  if (isNamedFontColor(value)) return { background: fontColorCssVar(value) };
  if (isCustomHex(value)) return { background: value };
  return { background: "var(--rq-page-fg)" };
}
