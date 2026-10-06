import assert from "node:assert/strict";
import test from "node:test";
import { getAllPoems } from "@/lib/content";
import { getCorpusEntries } from "@/lib/corpus/entries";
import {
  type SearchDoc,
  excerptAround,
  parseQuery,
  prepareDoc,
  searchPoems,
  splitMarked,
  toSearchDoc,
} from "@/lib/search";

const doc = (
  id: string,
  tune: string,
  poet: string,
  lines: string[],
  extra: { title?: string; preface?: string } = {},
): SearchDoc => [id, tune, extra.title ?? null, poet, "宋", null, extra.preface ?? null, lines];

const docs = [
  doc("liu-yong/ylL", "雨霖铃", "柳永", ["今宵酒醒何处，杨柳岸、晓风残月。", "此去经年"]),
  doc("su-shi/sdgt", "水调歌头", "苏轼", ["明月几时有，把酒问青天。"]),
  doc("su-shi/njj", "念奴娇", "苏轼", ["大江东去，浪淘尽"], { title: "赤壁怀古" }),
  doc("yan/lj", "临江仙", "晏幾道", ["梦后楼台高锁"]),
  doc("jiang-kui/yzm", "扬州慢", "姜夔", ["淮左名都"], { preface: "淳熙丙申至日，予过维扬。夜雪初霁" }),
  doc("rare/x", "甲", "某", ["前{{IMG:00004.jpeg}}后，明月"]),
].map(prepareDoc);

const ids = (query: string) => searchPoems(docs, query).map((h) => h.doc[0]);

test("a query is its Han characters, split on whitespace, without repeats", () => {
  assert.deepEqual(parseQuery(" 杨柳岸，晓风  明月 明月 abc "), ["杨柳岸晓风", "明月"]);
  assert.deepEqual(parseQuery("abc ，。"), []);
});

test("a phrase is found across the book's punctuation and marked as printed", () => {
  const [hit] = searchPoems(docs, "杨柳岸晓风");
  assert.equal(hit?.doc[0], "liu-yong/ylL");
  const line = hit!.doc[7][hit!.lines[0]!.line]!;
  const marked = splitMarked(line, hit!.lines[0]!.marks).filter((p) => p.marked);
  assert.deepEqual(marked.map((p) => p.text), ["杨柳岸、晓风"]);
});

test("terms narrow together, and a poet's name outranks a mention", () => {
  assert.deepEqual(ids("苏轼 明月"), ["su-shi/sdgt"]);
  assert.deepEqual(ids("苏轼"), ["su-shi/sdgt", "su-shi/njj"]);
  assert.deepEqual(ids("赤壁"), ["su-shi/njj"]);
  assert.deepEqual(searchPoems(docs, "赤壁")[0]?.title, [{ from: 0, to: 2 }]);
  assert.deepEqual(ids("苏轼 杨柳"), []);
});

test("a reader's simplified form finds the book's traditional one", () => {
  assert.deepEqual(ids("晏几道"), ["yan/lj"]);
});

test("a 小序 widens a search and is excerpted around the match", () => {
  const [hit] = searchPoems(docs, "维扬");
  assert.equal(hit?.doc[0], "jiang-kui/yzm");
  assert.ok(hit?.preface && hit.preface.length === 1);
  const excerpt = excerptAround(hit!.doc[6]!, hit!.preface!, 3);
  assert.equal(excerpt.text, "…，予过维扬。夜雪…");
  assert.deepEqual(
    splitMarked(excerpt.text, excerpt.marks).filter((p) => p.marked).map((p) => p.text),
    ["维扬"],
  );
});

test("a rare glyph keeps its place and is never matched or cut", () => {
  // 前□后 must not read as 前后.
  assert.deepEqual(ids("前后"), []);
  const [hit] = searchPoems(docs, "明月");
  assert.ok(hit);
  const excerpt = excerptAround("前{{IMG:00004.jpeg}}后", [{ from: 0, to: 1 }], 2);
  assert.equal(excerpt.text, "前{{IMG:00004.jpeg}}…");
});

test("the generated index covers every poem with its printed lines", () => {
  const entries = getCorpusEntries();
  const prefaces = new Map(getAllPoems().map((p) => [p.id, p.preface]));
  const index = entries.map((e) => toSearchDoc(e, prefaces.get(e.id) ?? null)).map(prepareDoc);
  assert.equal(index.length, 3508);

  const [first] = searchPoems(index, "杨柳岸晓风残月");
  assert.equal(first?.doc[3], "柳永");
  assert.ok(searchPoems(index, "晏几道").every((h) => h.doc[3] === "晏幾道"));
});
