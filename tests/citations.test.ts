import assert from "node:assert/strict";
import test from "node:test";
import {
  createCitationIndex,
  findQuotedPoems,
  resolveBlockQuote,
  segmentParagraph,
} from "@/lib/citations";
import { getCihuaEntries, getEntryQuotedSpans, getPoemCitations } from "@/lib/content";

const index = createCitationIndex([
  { id: "li-qingzhao/rmL", poet: "李清照", stanzas: [["昨夜雨疏风骤，", "浓睡不消残酒。"]] },
  { id: "feng/qtz", poet: "冯延巳", stanzas: [["庭院深深深几许，杨柳堆烟。"]] },
  { id: "ouyang/dlh", poet: "欧阳修", stanzas: [["庭院深深深几许，杨柳堆烟，帘幕无重数。"]] },
  { id: "he-zhu/yqe", poet: "贺铸", stanzas: [["灯前细雨檐花落，一夜凉生。"]] },
  { id: "xin/hxl", poet: "辛弃疾", stanzas: [["绿树听鹈鴂。更那堪、鹧鸪声住"]] },
]);

test("a block quotation matches on the whole opening, not the first printed line", () => {
  // The poem's first line is six characters; the key is eight.
  assert.equal(
    resolveBlockQuote(index, { author: "［宋］李清照", lines: ["昨夜雨疏风骤，", "浓睡不消残酒。"] }),
    "li-qingzhao/rmL",
  );
  // An observed variant letterform still reaches the poem.
  assert.equal(
    resolveBlockQuote(index, { author: "［宋］辛弃疾", lines: ["绿树听鵜鴂。更那堪、"] }),
    "xin/hxl",
  );
});

test("a disputed opening is settled by the poet the quotation names, or left alone", () => {
  const lines = ["庭院深深深几许，", "杨柳堆烟"];
  assert.equal(resolveBlockQuote(index, { author: "［宋］欧阳修", lines }), "ouyang/dlh");
  assert.equal(resolveBlockQuote(index, { author: null, lines }), null);
});

test("prose quotations link only when one poem holds the line and nobody else is credited", () => {
  const para = "王国维称“昨夜雨疏风骤”。杜甫诗“灯前细雨檐花落”，又“庭院深深深几许”。";
  const spans = findQuotedPoems(index, para);
  // 杜甫诗 marks a 诗 the 词 merely borrowed; 庭院深深 belongs to two poems.
  assert.deepEqual(spans.map((s) => s.poemId), ["li-qingzhao/rmL"]);
  assert.equal(para.slice(spans[0]!.start, spans[0]!.end), "昨夜雨疏风骤");

  const attributed = "“灯前细雨檐花落”杜甫《醉时歌》，贺铸以之入词。";
  assert.deepEqual(findQuotedPoems(index, attributed), []);
  // A tune named after the quotation is not an attribution.
  const named = "“灯前细雨檐花落”词名《忆秦娥》，即此。";
  assert.deepEqual(findQuotedPoems(index, named).map((s) => s.poemId), ["he-zhu/yqe"]);
});

test("a paragraph segments around its quoted spans without losing text", () => {
  const para = "称“昨夜雨疏风骤”为佳。";
  const segments = segmentParagraph(para, findQuotedPoems(index, para));
  assert.equal(segments.map((s) => s.text).join(""), para);
  assert.deepEqual(
    segments.map((s) => s.poemId),
    [null, "li-qingzhao/rmL", null],
  );
});

test("the corpus links 词话 to poems in both directions", () => {
  const citations = getPoemCitations("li-qingzhao/0002-ru-meng-ling");
  assert.ok(citations.some((c) => c.bookTitle === "人间词话" && c.excerpts.length === 0));
  assert.ok(citations.some((c) => c.excerpts.includes("昨夜雨疏风骤")));
  for (const c of citations) assert.match(c.href, /^\/books\/[a-z-]+\/\d+\/#\d{4}$/);

  // 人间词话【壹】's quotation of 欧阳修 stays the golden case.
  const [first] = getCihuaEntries("ren-jian-ci-hua").filter((e) => e.ordinal === "壹");
  assert.ok(first?.quotes[0]?.poemId?.startsWith("ouyang-xiu/"));

  // 白雨斋词话 quotes 温庭筠's first 菩萨蛮 by its opening line.
  const linked = getCihuaEntries("bai-yu-zhai-ci-hua").flatMap((e) =>
    getEntryQuotedSpans(e.id).flat().map((s) => s.poemId),
  );
  assert.ok(linked.includes("wen-tingyun/0001-pu-sa-man"));
});
