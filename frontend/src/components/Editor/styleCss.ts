import type { CustomStyles, NamedStyle } from "@/api/types";

function styleRule(selector: string, style: NamedStyle): string {
  const a = style.attrs || {};
  const decls: string[] = [];
  if (a.font_family) decls.push(`font-family: "${a.font_family}", serif`);
  if (a.font_size_pt != null) decls.push(`font-size: ${a.font_size_pt}pt`);
  if (a.font_weight != null) decls.push(`font-weight: ${a.font_weight}`);
  if (a.italic) decls.push("font-style: italic");
  if (a.underline) decls.push("text-decoration: underline");
  if (a.line_height != null) decls.push(`line-height: ${a.line_height}`);
  if (a.space_before_em != null)
    decls.push(`margin-top: ${a.space_before_em}em`);
  if (a.space_after_em != null)
    decls.push(`margin-bottom: ${a.space_after_em}em`);
  if (a.align) decls.push(`text-align: ${a.align}`);
  if (a.indent_em != null) decls.push(`margin-left: ${a.indent_em}em`);
  if (a.first_line_indent_em != null)
    decls.push(`text-indent: ${a.first_line_indent_em}em`);
  if (!decls.length) return "";
  return `${selector} { ${decls.join("; ")}; }`;
}

export function buildStylesheet(styles: CustomStyles | undefined): string {
  if (!styles) return "";
  const rules: string[] = [];
  for (const [id, style] of Object.entries(styles.paragraph || {})) {
    rules.push(styleRule(`.prose-editor [data-rq-style="${id}"]`, style));
    // Also map heading levels / blockquote without attr for defaults
    if (id === "heading_1")
      rules.push(styleRule(".prose-editor h1:not([data-rq-style])", style));
    if (id === "heading_2")
      rules.push(styleRule(".prose-editor h2:not([data-rq-style])", style));
    if (id === "heading_3")
      rules.push(styleRule(".prose-editor h3:not([data-rq-style])", style));
    if (id === "block_quote")
      rules.push(
        styleRule(".prose-editor blockquote:not([data-rq-style])", style)
      );
    if (id === "normal")
      rules.push(styleRule(".prose-editor p:not([data-rq-style])", style));
  }
  for (const [id, style] of Object.entries(styles.character || {})) {
    rules.push(
      styleRule(`.prose-editor [data-rq-char-style="${id}"]`, style)
    );
  }
  return rules.filter(Boolean).join("\n");
}
