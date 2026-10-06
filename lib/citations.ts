/**
 * Where the 词话 talk about the poems the book prints.
 *
 * Two kinds of evidence, both resolved against the poem text itself rather than
 * against titles, which the critics cite loosely and by every alias a tune has:
 *
 * - a quotation printed as its own block under a heading — 人间词话 sets whole
 *   poems out this way — matched by its opening characters;
 * - a line quoted inside the prose, between “” or 「」, matched anywhere in a
 *   poem. This is how the critics mostly work: 陈廷焯 names a 词 by the line he
 *   admires and moves on.
 *
 * Both are pure and run at build time; nothing here needs the source EPUB, so
 * the links can be recomputed from the committed corpus.
 */

/** A poem as the matcher sees it: its whole body, Han characters only. */
export type CitablePoem = { id: string; poet: string; stanzas: string[][] };

/** A quotation printed as its own block in a 词话 entry. */
export type BlockQuote = { author: string | null; lines: string[] };

/** A line quoted inside a 词话 paragraph, located in the paragraph string. */
export type QuotedSpan = {
  /** Offset of the quoted text, just inside the opening mark. */
  start: number;
  /** Offset just past the quoted text, before the closing mark. */
  end: number;
  poemId: string;
};

export type CitationIndex = {
  poems: readonly { id: string; poet: string; text: string }[];
};

/**
 * Letterforms the critics' editions print that the anthology normalises.
 * Kept to forms actually observed in the corpus, so a fold never turns one
 * real word into another.
 */
const VARIANT_FOLDS: Readonly<Record<string, string>> = {
  鵜: "鹈",
};

/** Opening characters a block quotation must share with the poem it prints. */
export const BLOCK_PREFIX = 8;

/**
 * The shortest prose quotation that may stand for a poem. Five characters is a
 * single 词 line; anything shorter is a phrase the critics share with everyone.
 */
export const MIN_INLINE_QUOTE = 5;

/** Quoted runs worth testing: long enough to be a line, short enough not to be a passage. */
const INLINE_QUOTE = /[“「『]([^“”「」『』]{4,80})[”」』]/g;

/** Han characters only — punctuation, spacing and rare-glyph tokens dropped. */
export function hanOnly(text: string): string {
  return text
    .replace(/\{\{(?:IMG|NOIMG):[^}]*\}\}/g, "")
    .replace(/[^\p{Script=Han}]/gu, "")
    .replace(/./gu, (ch) => VARIANT_FOLDS[ch] ?? ch);
}

export function createCitationIndex(poems: readonly CitablePoem[]): CitationIndex {
  return {
    poems: poems.map((p) => ({ id: p.id, poet: p.poet, text: hanOnly(p.stanzas.flat().join("")) })),
  };
}

/**
 * The poem a block quotation prints, by its opening.
 *
 * The opening is taken from the whole body, not the first printed line: some
 * volumes break 如梦令 after 昨夜雨疏风骤, six characters, and a first-line key
 * would never reach eight. A prefix shared by several poems is settled by the
 * poet the quotation names — 庭院深深深几许 stands under both 冯延巳 and 欧阳修 —
 * and dropped if that does not settle it.
 */
export function resolveBlockQuote(index: CitationIndex, quote: BlockQuote): string | null {
  const key = hanOnly(quote.lines.join("")).slice(0, BLOCK_PREFIX);
  if (key.length < BLOCK_PREFIX) return null;

  const candidates = index.poems.filter((p) => p.text.startsWith(key));
  if (candidates.length <= 1) return candidates[0]?.id ?? null;

  const author = (quote.author ?? "").replace(/^［[^］]*］/, "").trim();
  const named = candidates.filter((p) => author.includes(p.poet));
  return named.length === 1 ? (named[0]?.id ?? null) : null;
}

/**
 * An editor's attribution straight after a closing mark: a name, a title, then
 * punctuation. Without the punctuation it is the next sentence — 李元膺《鹧鸪天》云.
 */
const ATTRIBUTION = /^(\p{Script=Han}{2,3})《[^》]*》(?=[，。、；）]|$)/u;

/** Words that sit where an attribution's name would and name the tune instead — 词名《捣练子》. */
const NOT_A_NAME = /[词调名牌]/;

/** How far before a quotation to look for the word that calls it a 诗. */
const LEAD_WINDOW = 3;

/**
 * Lines quoted in a paragraph that occur in exactly one poem.
 *
 * A line found in two poems — a borrowed line, a 词 printed under two names —
 * is left unlinked rather than sent to the wrong one. So is a line the critic
 * quotes as somebody's 诗: 词人 borrowed freely from 杜甫 and 贾岛, and 杜甫诗
 * “灯前细雨檐花落” is about 杜甫 even though 贺铸 set the line in a 词. The
 * editors of 人间词话 attribute such lines just after the closing mark —
 * “秋风吹渭水，落叶满长安”贾岛《忆江上吴处士》 — and that is read the same way.
 */
export function findQuotedPoems(index: CitationIndex, paragraph: string): QuotedSpan[] {
  const spans: QuotedSpan[] = [];
  for (const match of paragraph.matchAll(INLINE_QUOTE)) {
    const quoted = match[1] ?? "";
    const key = hanOnly(quoted);
    if (key.length < MIN_INLINE_QUOTE) continue;

    const open = match.index ?? 0;
    const lead = paragraph.slice(Math.max(0, open - LEAD_WINDOW), open);
    if (lead.includes("诗") && !lead.includes("词")) continue;

    let found: (typeof index.poems)[number] | null = null;
    let ambiguous = false;
    for (const poem of index.poems) {
      if (!poem.text.includes(key)) continue;
      if (found) {
        ambiguous = true;
        break;
      }
      found = poem;
    }
    if (!found || ambiguous) continue;

    const start = open + 1;
    const end = start + quoted.length;
    const attributed = ATTRIBUTION.exec(paragraph.slice(end + 1))?.[1];
    if (attributed && attributed !== found.poet && !NOT_A_NAME.test(attributed)) continue;

    spans.push({ start, end, poemId: found.id });
  }
  return spans;
}

export type TextSegment = { text: string; poemId: string | null };

/** Cut a paragraph at its quoted spans, so a renderer can link each one. */
export function segmentParagraph(paragraph: string, spans: readonly QuotedSpan[]): TextSegment[] {
  const segments: TextSegment[] = [];
  let last = 0;
  for (const span of spans) {
    if (span.start > last) segments.push({ text: paragraph.slice(last, span.start), poemId: null });
    segments.push({ text: paragraph.slice(span.start, span.end), poemId: span.poemId });
    last = span.end;
  }
  if (last < paragraph.length) segments.push({ text: paragraph.slice(last), poemId: null });
  return segments;
}
