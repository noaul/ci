import type { PoemCitation } from "@/lib/content";
import { CITATIONS_ANCHOR, COMMENTARY_ANCHOR, NOTES_ANCHOR } from "@/lib/library";
import type { Annotation } from "@/pipeline/src/types";
import { RareText } from "./RareText";
import Link from "./StaticLink";

/**
 * ◎ notes — allusion sources and the editor's own word glosses.
 *
 * Set compactly, like a reference apparatus: a glossed headword leads its
 * entry in cinnabar, a quoted allusion carries its 出处 inline.
 */
export function NoteList({ notes }: { notes: Annotation[] }) {
  if (notes.length === 0) return null;
  return (
    <section id={NOTES_ANCHOR} className="mt-10 scroll-mt-20">
      <SectionHeading>注释</SectionHeading>
      <ul className="mt-3 space-y-2.5">
        {notes.map((note, i) => (
          <li key={i} className="text-[0.9375rem] leading-7 text-ink-soft">
            {note.headword && (
              <b className="font-normal text-cinnabar">{note.headword}</b>
            )}
            <RareText>
              {note.headword ? note.text.slice(note.headword.length) : note.text}
            </RareText>
            {note.source && (
              <cite className="ml-1 not-italic text-ink-faint">
                （<RareText>{note.source}</RareText>）
              </cite>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * ◆ 历代辑评 — collected criticism, from Song colophons to 20th-century scholars.
 *
 * Given as separate quoted voices rather than a run-on list: each is a distinct
 * critic reading the same poem, and the attribution is the point.
 */
export function CommentaryList({ commentary }: { commentary: Annotation[] }) {
  if (commentary.length === 0) return null;
  return (
    <section id={COMMENTARY_ANCHOR} className="mt-10 scroll-mt-20">
      <SectionHeading>辑评</SectionHeading>
      <div className="mt-3 space-y-4">
        {commentary.map((c, i) => (
          <figure key={i} className="ci-quote text-[0.9375rem] leading-7 text-ink-soft">
            <blockquote className="whitespace-pre-line">
              <RareText>{c.text}</RareText>
            </blockquote>
            {c.source && (
              <figcaption className="mt-1.5 text-[0.8125rem] text-ink-faint">
                —— <RareText>{c.source}</RareText>
              </figcaption>
            )}
          </figure>
        ))}
      </div>
    </section>
  );
}

/**
 * 词话 — where the critics in the last five volumes print or quote this poem.
 *
 * The 辑评 above are what the editors gathered under the poem; these run the
 * other way, from the 词话 to the poem, so each leads back to its entry with
 * the lines the critic thought worth quoting.
 */
export function CitationList({ citations }: { citations: PoemCitation[] }) {
  if (citations.length === 0) return null;
  return (
    <section id={CITATIONS_ANCHOR} className="mt-10 scroll-mt-20">
      <SectionHeading>词话</SectionHeading>
      <ul className="mt-3 space-y-3">
        {citations.map((c) => (
          <li key={c.href} className="text-[0.9375rem] leading-7 text-ink-soft">
            <Link href={c.href} className="group">
              <span className="group-hover:text-cinnabar">《{c.bookTitle}》</span>
              <span className="ml-1 text-ink-faint">{c.label}</span>
            </Link>
            {c.excerpts.length > 0 ? (
              <p className="font-kai text-ink">
                {c.excerpts.map((line, i) => (
                  <q key={i} className="mr-2">
                    <RareText>{line}</RareText>
                  </q>
                ))}
              </p>
            ) : (
              <p className="text-[0.8125rem] text-ink-faint">录全篇</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A compact section mark — a cinnabar tick, the label, then a rule out to the
 * margin. Sized to sit under a page title without competing with it.
 */
export function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="ci-eyebrow">{children}</h2>;
}
