/**
 * Single-pass manuscript metrics per SPEC:
 * strip tags/comments/annotations, unescape entities, treat em-dash as word boundary.
 */

export type TextMetrics = {
  words: number;
  characters: number;
  pages: number;
  tokens: number;
};

export type SceneCounts = {
  words: number;
  characters: number;
};

export type ScopeStats = {
  words: number;
  pages: number;
  delta: number;
};

/** Publishing page estimate from summed character counts. */
export function pagesFromChars(characters: number): number {
  return characters === 0 ? 0 : characters / 6 / 250;
}

export function scopeStats(
  counts: SceneCounts,
  baselineWords: number
): ScopeStats {
  return {
    words: counts.words,
    pages: pagesFromChars(counts.characters),
    delta: counts.words - baselineWords,
  };
}

const COMMENT_MARK_RE = /<mark\b[^>]*data-rq-comment\b[^>]*>[\s\S]*?<\/mark>/gi;
const TAG_RE = /<[^>]+>/g;
const ENTITY_RE = /&(#x?[0-9a-f]+|[a-z]+);/gi;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
};

function unescapeEntities(text: string): string {
  return text.replace(ENTITY_RE, (_, name: string) => {
    const lower = name.toLowerCase();
    if (lower.startsWith("#x")) {
      return String.fromCodePoint(parseInt(lower.slice(2), 16));
    }
    if (lower.startsWith("#")) {
      return String.fromCodePoint(parseInt(lower.slice(1), 10));
    }
    return ENTITIES[lower] ?? "";
  });
}

export function computeMetrics(html: string): TextMetrics {
  let text = html.replace(COMMENT_MARK_RE, " ");
  text = text.replace(TAG_RE, " ");
  text = unescapeEntities(text);
  // Em-dashes are word boundaries
  text = text.replace(/—/g, " ");
  text = text.replace(/\s+/g, " ").trim();

  const characters = text.length;
  const words = text === "" ? 0 : text.split(" ").filter(Boolean).length;
  const pages = characters === 0 ? 0 : characters / 6 / 250;
  const tokens = Math.ceil(characters / 4);

  return { words, characters, pages, tokens };
}
