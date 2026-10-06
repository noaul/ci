"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Numeral } from "@/app/_components/Numeral";
import { RareParts } from "@/app/_components/RareParts";
import Link from "@/app/_components/StaticLink";
import { parseRare } from "@/lib/rare";
import {
  SEARCH_INPUT_ID,
  type LineMark,
  type PreparedDoc,
  type SearchDoc,
  type SearchHit,
  excerptAround,
  parseQuery,
  prepareDoc,
  searchIndexUrl,
  searchKey,
  searchPoems,
  splitMarked,
} from "@/lib/search";

/** Results listed before the reader asks for more. */
const PAGE = 40;

/** Matched lines shown under a result; the rest are counted. */
const LINES_SHOWN = 3;

/** Things worth typing, for a reader facing an empty box. */
const SUGGESTIONS = ["杨柳岸晓风", "明月", "苏轼 江", "浣溪沙", "扬州", "梅"] as const;

type Corpus = { docs: PreparedDoc[]; poets: Map<string, string>; tunes: Map<string, string> };

/**
 * One fetch per visit. Leaving the page and coming back — or searching from
 * the drawer again — reuses the corpus already in memory.
 */
let loading: Promise<Corpus> | null = null;

function loadCorpus(): Promise<Corpus> {
  loading ??= fetch(searchIndexUrl())
    .then((response) => {
      if (!response.ok) throw new Error(`search index: ${response.status}`);
      return response.json() as Promise<SearchDoc[]>;
    })
    .then((raw) => {
      const docs = raw.map(prepareDoc);
      const poets = new Map<string, string>();
      const tunes = new Map<string, string>();
      for (const [id, tune, , poet, , tuneId] of raw) {
        poets.set(searchKey(poet), id.split("/")[0] ?? "");
        if (tuneId) tunes.set(searchKey(tune), tuneId);
      }
      return { docs, poets, tunes };
    })
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}

const readQuery = (): string => {
  try {
    return new URLSearchParams(window.location.search).get("q") ?? "";
  } catch {
    return "";
  }
};

/**
 * 检索.
 *
 * The box searches as the reader types — a half-remembered line is found by
 * typing until it appears, not by guessing it whole and pressing return — and
 * keeps the query in the address, so a search can be shared or come back to.
 */
export function SearchPage({ total }: { total: number }) {
  const [query, setQuery] = useState("");
  const [corpus, setCorpus] = useState<Corpus | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [seeded, setSeeded] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const deferred = useDeferredValue(query);

  const load = useCallback(() => {
    setFailed(false);
    loadCorpus().then(setCorpus, () => setFailed(true));
  }, []);

  useEffect(() => {
    const initial = readQuery();
    setQuery(initial);
    setSeeded(true);
    if (!initial) input.current?.focus();
    load();
  }, [load]);

  // The address follows the box without stacking a history entry per keystroke
  // — once the box has been seeded from it, and once typing has settled.
  useEffect(() => {
    if (!seeded || deferred !== query) return;
    const url = new URL(window.location.href);
    if (deferred) url.searchParams.set("q", deferred);
    else url.searchParams.delete("q");
    window.history.replaceState(window.history.state, "", url);
  }, [seeded, deferred, query]);

  useEffect(() => setShown(PAGE), [deferred]);

  const terms = useMemo(() => parseQuery(deferred), [deferred]);
  const hits = useMemo(
    () => (corpus && terms.length > 0 ? searchPoems(corpus.docs, deferred) : []),
    [corpus, deferred, terms],
  );

  const shortcuts = useMemo(() => {
    if (!corpus) return [];
    const out: { href: string; label: string; kind: string }[] = [];
    for (const term of terms) {
      const poetId = corpus.poets.get(term);
      if (poetId) out.push({ href: `/poets/${poetId}/`, label: term, kind: "词人" });
      const tuneId = corpus.tunes.get(term);
      if (tuneId) out.push({ href: `/tunes/${tuneId}/`, label: term, kind: "词牌" });
    }
    return out;
  }, [corpus, terms]);

  const choose = (text: string) => {
    setQuery(text);
    input.current?.focus();
  };

  let status: React.ReactNode;
  if (failed) {
    status = (
      <>
        此刻取不到全书索引。
        <button type="button" onClick={load} className="ml-2 text-cinnabar hover:underline">
          再试一次
        </button>
      </>
    );
  } else if (!corpus) {
    status = deferred ? "正在取回全书……" : null;
  } else if (deferred && terms.length === 0) {
    status = "请输入汉字：词句、词牌、词题或词人。";
  } else if (terms.length > 0) {
    status = hits.length > 0 ? `共 ${hits.length} 首` : "全书中没有找到。";
  }

  return (
    <div>
      <h1 className="ci-page-title">检索</h1>
      <p className="ci-page-lede">
        在 <Numeral value={total} /> 首词中按词句、词牌、词题、词人检索，不计标点。以空格分隔几个词，可以逐步缩小范围。
      </p>

      <form
        role="search"
        className="ci-search-form mt-8"
        onSubmit={(event) => {
          event.preventDefault();
          input.current?.blur();
        }}
      >
        <label htmlFor={SEARCH_INPUT_ID} className="sr-only">
          检索全书
        </label>
        <input
          ref={input}
          id={SEARCH_INPUT_ID}
          name="q"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="如：杨柳岸晓风"
          autoComplete="off"
          enterKeyHint="search"
          spellCheck={false}
          className="ci-search-input"
        />
      </form>

      <p className="mt-3 min-h-[1.75rem] text-sm text-ink-faint" aria-live="polite">
        {status}
      </p>

      {!deferred && (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label="试试检索">
          {SUGGESTIONS.map((text) => (
            <li key={text}>
              <button type="button" className="ci-search-chip" onClick={() => choose(text)}>
                {text}
              </button>
            </li>
          ))}
        </ul>
      )}

      {shortcuts.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {shortcuts.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="text-cinnabar hover:underline">
                <span className="text-ink-faint">{s.kind}</span> {s.label} →
              </Link>
            </li>
          ))}
        </ul>
      )}

      {hits.length > 0 && (
        <ol className="mt-6">
          {hits.slice(0, shown).map((hit) => (
            <SearchResult key={hit.doc[0]} hit={hit} />
          ))}
        </ol>
      )}

      {hits.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="ci-search-more mt-6"
        >
          再列 {Math.min(PAGE, hits.length - shown)} 首（尚余 {hits.length - shown} 首）
        </button>
      )}
    </div>
  );
}

function SearchResult({ hit }: { hit: SearchHit }) {
  const [id, tune, title, poet, dynasty, , preface, lines] = hit.doc;
  const extra = hit.lines.length - LINES_SHOWN;

  return (
    <li className="ci-search-hit">
      <Link href={`/poems/${id}/`} className="group block">
        <span className="font-kai text-lg text-ink group-hover:text-cinnabar">
          <Rare text={tune} />
          {title && (
            <span className="ml-2 text-base text-ink-soft">
              <Marked text={title} marks={hit.title} />
            </span>
          )}
        </span>
        <span className="ml-3 text-xs text-ink-faint">
          〔{dynasty}〕{poet}
        </span>
      </Link>

      <div className="mt-1.5 font-kai leading-8 text-ink-soft">
        {hit.lines.slice(0, LINES_SHOWN).map(({ line, marks }) => (
          <p key={line}>
            <Marked text={lines[line] ?? ""} marks={marks} />
          </p>
        ))}
        {hit.lines.length === 0 && hit.preface && preface && (
          <p className="text-[0.9375rem]">
            <span className="mr-2 text-xs text-ink-faint">序</span>
            <Marked {...excerptAround(preface, hit.preface)} />
          </p>
        )}
        {hit.lines.length === 0 && !hit.preface && (
          <p>
            <Rare text={lines[0] ?? ""} />
          </p>
        )}
        {extra > 0 && <p className="text-xs text-ink-faint">另有 {extra} 处</p>}
      </div>
    </li>
  );
}

function Rare({ text }: { text: string }) {
  return <RareParts parts={parseRare(text)} />;
}

function Marked({ text, marks }: { text: string; marks: LineMark[] }) {
  return splitMarked(text, marks).map((part, i) =>
    part.marked ? (
      <mark key={i} className="ci-search-mark">
        <Rare text={part.text} />
      </mark>
    ) : (
      <Rare key={i} text={part.text} />
    ),
  );
}
