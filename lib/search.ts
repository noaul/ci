import { CORPUS_BASE, type CorpusEntry } from "@/lib/corpus/shards";

/**
 * 检索 — finding a 词 by any line of it, its 词牌, its title or its poet.
 *
 * The reader of a 词集 searches for a phrase they half remember, so this is
 * exact substring search over Han characters, not word search: 杨柳岸晓风 must
 * find 柳永 even though the book prints a comma inside it. The whole corpus is
 * one compact file, fetched the first time somebody searches and matched in
 * the browser; a static host has nothing to run a query on.
 *
 * Everything here is pure and free of Node imports: the generator writes the
 * file, the search page reads it, and the tests check both.
 */

export const SEARCH_INDEX_FILE = "search.json";

/** The search page's box, for the site-wide 「/」 shortcut to find. */
export const SEARCH_INPUT_ID = "ci-search-input";

export const searchIndexUrl = (base = CORPUS_BASE): string => `${base}/${SEARCH_INDEX_FILE}`;

/** One poem, as a tuple — the field names would otherwise be a fifth of the file. */
export type SearchDoc = [
  id: string,
  tune: string,
  title: string | null,
  poet: string,
  dynasty: string,
  tuneId: string | null,
  preface: string | null,
  lines: string[],
];

export function toSearchDoc(entry: CorpusEntry, preface: string | null): SearchDoc {
  return [
    entry.id,
    entry.tune,
    entry.title,
    entry.poet,
    entry.dynasty,
    entry.tuneId,
    preface,
    entry.lines,
  ];
}

/**
 * Letterforms the book keeps that a reader will not type: the volume prints
 * 晏幾道, and everybody searches 晏几道.
 */
const SEARCH_FOLDS: Readonly<Record<string, string>> = {
  幾: "几",
  鵜: "鹈",
};

const RARE_TOKEN = /\{\{(?:IMG|NOIMG):[^}]*\}\}/y;
const HAN = /\p{Script=Han}/u;

/** Stands in the matched text for a glyph printed as a picture; no query contains it. */
const GLYPH = "\u0000";

const fold = (ch: string): string => SEARCH_FOLDS[ch] ?? ch;

/** Han characters only, folded — what a query and a field are compared as. */
export function searchKey(text: string): string {
  let out = "";
  for (const ch of text.replace(/\{\{(?:IMG|NOIMG):[^}]*\}\}/g, GLYPH)) {
    if (ch === GLYPH) out += GLYPH;
    else if (HAN.test(ch)) out += fold(ch);
  }
  return out;
}

/** The terms of a query: whitespace separates them, everything but Han drops out. */
export function parseQuery(query: string): string[] {
  return [...new Set(query.split(/\s+/).map(searchKey).filter((t) => t && !t.includes(GLYPH)))];
}

/**
 * Printed text, reduced to what a query is matched against but still able to
 * say where each matched character was printed.
 */
export type IndexedText = {
  /** The Han characters, folded, across line breaks. */
  key: string;
  /**
   * For each unit of `key`: its line, and its start and end offsets in that
   * line. Typed arrays, because three and a half thousand poems of small
   * objects is real memory on a phone.
   */
  lineOf: Uint16Array;
  from: Uint16Array;
  to: Uint16Array;
};

export function indexText(lines: readonly string[]): IndexedText {
  let key = "";
  const positions: number[] = [];

  lines.forEach((line, l) => {
    let i = 0;
    while (i < line.length) {
      RARE_TOKEN.lastIndex = i;
      const token = RARE_TOKEN.exec(line);
      if (token) {
        key += GLYPH;
        positions.push(l, i, i + token[0].length);
        i += token[0].length;
        continue;
      }
      const ch = String.fromCodePoint(line.codePointAt(i) ?? 0);
      if (HAN.test(ch)) {
        // `indexOf` counts UTF-16 units, and an Extension B character is two:
        // record the character once per unit so positions stay aligned.
        const folded = fold(ch);
        key += folded;
        for (let u = 0; u < folded.length; u++) positions.push(l, i, i + ch.length);
      }
      i += ch.length;
    }
  });

  const column = (offset: number) =>
    Uint16Array.from({ length: key.length }, (_, k) => positions[k * 3 + offset] ?? 0);
  return { key, lineOf: column(0), from: column(1), to: column(2) };
}

export type PreparedDoc = {
  doc: SearchDoc;
  poet: string;
  tune: string;
  title: IndexedText;
  body: IndexedText;
  preface: IndexedText;
};

/** Index one poem once, so every keystroke afterwards is plain `indexOf`. */
export function prepareDoc(doc: SearchDoc): PreparedDoc {
  const [, tune, title, poet, , , preface, lines] = doc;
  return {
    doc,
    poet: searchKey(poet),
    tune: searchKey(tune),
    title: indexText(title ? [title] : []),
    body: indexText(lines),
    preface: indexText(preface ? [preface] : []),
  };
}

/** A stretch of one printed line to mark, in that line's own string offsets. */
export type LineMark = { from: number; to: number };

export type MarkedLine = { line: number; marks: LineMark[] };

export type SearchHit = {
  doc: SearchDoc;
  score: number;
  /** Marks in the 词题. */
  title: LineMark[];
  /** Printed lines carrying a match, with what to mark in each — in poem order. */
  lines: MarkedLine[];
  /** Marks in the 小序, when a term is found there and nowhere else. */
  preface: LineMark[] | null;
};

/**
 * How much a field answering a term counts. A reader who types a poet's name
 * wants that poet before every poem that happens to contain the name; one who
 * types a 词牌 wants that 词牌; and a match at the very opening is the line a
 * reader remembers a 词 by. The 小序 counts only for a term nothing else
 * answers, so it can widen a search without reordering one.
 */
const WEIGHT = {
  poetExact: 100,
  tuneExact: 80,
  poet: 60,
  tune: 40,
  title: 30,
  body: 20,
  opening: 15,
  preface: 8,
} as const;

function scoreTerm(p: PreparedDoc, term: string): number {
  let score = 0;
  if (p.poet === term) score += WEIGHT.poetExact;
  else if (p.poet.includes(term)) score += WEIGHT.poet;
  if (p.tune === term) score += WEIGHT.tuneExact;
  else if (p.tune.includes(term)) score += WEIGHT.tune;
  if (p.title.key.includes(term)) score += WEIGHT.title;
  const at = p.body.key.indexOf(term);
  if (at >= 0) score += WEIGHT.body + (at === 0 ? WEIGHT.opening : 0);
  if (score === 0 && p.preface.key.includes(term)) score += WEIGHT.preface;
  return score;
}

/** Every occurrence of the terms in a text, as marks on its printed lines. */
export function markText(text: IndexedText, terms: readonly string[]): MarkedLine[] {
  const byLine = new Map<number, LineMark[]>();
  for (const term of terms) {
    for (let at = text.key.indexOf(term); at >= 0; at = text.key.indexOf(term, at + term.length)) {
      // One mark per line the occurrence touches, spanning the punctuation
      // inside it, so 杨柳岸，晓风 is marked as the reader reads it.
      const spans = new Map<number, LineMark>();
      for (let k = at; k < at + term.length; k++) {
        const line = text.lineOf[k] ?? 0;
        const span = spans.get(line);
        if (span) span.to = text.to[k] ?? span.to;
        else spans.set(line, { from: text.from[k] ?? 0, to: text.to[k] ?? 0 });
      }
      for (const [line, mark] of spans) {
        let marks = byLine.get(line);
        if (!marks) byLine.set(line, (marks = []));
        marks.push(mark);
      }
    }
  }
  return [...byLine.entries()]
    .sort(([a], [b]) => a - b)
    .map(([line, marks]) => ({ line, marks: mergeMarks(marks) }));
}

/** Overlapping or touching marks become one, in order. */
export function mergeMarks(marks: readonly LineMark[]): LineMark[] {
  const sorted = [...marks].sort((a, b) => a.from - b.from);
  const out: LineMark[] = [];
  for (const mark of sorted) {
    const last = out.at(-1);
    if (last && mark.from <= last.to) last.to = Math.max(last.to, mark.to);
    else out.push({ ...mark });
  }
  return out;
}

/**
 * Every poem that answers all the terms, best first.
 *
 * Terms are ANDed: 苏轼 明月 is 苏轼's poems with 明月 in them, which is how a
 * reader narrows a half-remembered line. Ties keep corpus order, so a search
 * lists a poet's 词 in the order the book prints them.
 */
export function searchPoems(docs: readonly PreparedDoc[], query: string): SearchHit[] {
  const terms = parseQuery(query);
  if (terms.length === 0) return [];

  const hits: SearchHit[] = [];
  for (const p of docs) {
    let score = 0;
    const prefaceOnly: string[] = [];
    for (const term of terms) {
      const s = scoreTerm(p, term);
      if (s === 0) {
        score = 0;
        break;
      }
      if (s === WEIGHT.preface) prefaceOnly.push(term);
      score += s;
    }
    if (score === 0) continue;

    hits.push({
      doc: p.doc,
      score,
      title: markText(p.title, terms)[0]?.marks ?? [],
      lines: markText(p.body, terms),
      preface: prefaceOnly.length > 0 ? (markText(p.preface, prefaceOnly)[0]?.marks ?? []) : null,
    });
  }
  return hits.sort((a, b) => b.score - a.score);
}

/**
 * A window of a long text around its first mark — a 小序 can run to a
 * paragraph, and a result needs only the sentence that answered.
 *
 * The window never cuts a rare-glyph token in half, and says with an ellipsis
 * where it cut the text.
 */
export function excerptAround(
  text: string,
  marks: readonly LineMark[],
  radius = 24,
): { text: string; marks: LineMark[] } {
  const first = marks[0];
  const last = marks.at(-1);
  if (!first || !last) return { text, marks: [] };

  let start = Math.max(0, first.from - radius);
  let end = Math.min(text.length, last.to + radius);
  for (const token of text.matchAll(/\{\{(?:IMG|NOIMG):[^}]*\}\}/g)) {
    const from = token.index ?? 0;
    const to = from + token[0].length;
    if (start > from && start < to) start = from;
    if (end > from && end < to) end = to;
  }

  const lead = start > 0 ? "…" : "";
  const shift = lead.length - start;
  return {
    text: `${lead}${text.slice(start, end)}${end < text.length ? "…" : ""}`,
    marks: marks
      .filter((m) => m.from >= start && m.to <= end)
      .map((m) => ({ from: m.from + shift, to: m.to + shift })),
  };
}

/** Cut a printed line at its marks, for a renderer to wrap the marked runs. */
export function splitMarked(
  line: string,
  marks: readonly LineMark[],
): { text: string; marked: boolean }[] {
  const parts: { text: string; marked: boolean }[] = [];
  let last = 0;
  for (const mark of marks) {
    if (mark.from > last) parts.push({ text: line.slice(last, mark.from), marked: false });
    parts.push({ text: line.slice(mark.from, mark.to), marked: true });
    last = mark.to;
  }
  if (last < line.length) parts.push({ text: line.slice(last), marked: false });
  return parts;
}
