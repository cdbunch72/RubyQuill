/** Bundled core manuscript + UI font families (OFL WOFF2 under /fonts/core). */
export const CORE_FONTS = [
  { family: "Source Serif 4", role: "serif" },
  { family: "Libre Baskerville", role: "serif" },
  { family: "EB Garamond", role: "serif" },
  { family: "Crimson Pro", role: "serif" },
  { family: "Source Sans 3", role: "sans" },
  { family: "IBM Plex Sans", role: "sans" },
  { family: "Open Sans", role: "sans" },
  { family: "Source Code Pro", role: "mono" },
  { family: "IBM Plex Mono", role: "mono" },
  { family: "Noto Emoji", role: "emoji" },
] as const;

export type CoreFontFamily = (typeof CORE_FONTS)[number]["family"];

export function projectFontFaceCss(
  slugPath: string,
  fonts: { family: string; weights: number[]; files: string[] }[]
): string {
  const rules: string[] = [];
  for (const font of fonts) {
    for (let i = 0; i < font.files.length; i++) {
      const rel = font.files[i]!;
      const weight = font.weights[Math.min(i, font.weights.length - 1)] ?? 400;
      const name = rel.split("/").pop() ?? "";
      const url = `/api/projects/${slugPath}/assets/fonts/${rel
        .replace(/^assets\/fonts\//, "")
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`;
      rules.push(
        [
          "@font-face {",
          `  font-family: '${font.family}';`,
          "  font-style: normal;",
          `  font-weight: ${weight};`,
          "  font-display: swap;",
          `  src: url('${url}') format('woff2');`,
          `  /* ${name} */`,
          "}",
        ].join("\n")
      );
    }
  }
  return rules.join("\n\n");
}
