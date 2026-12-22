import { ManuscriptRange } from "../../range/manuscript-range";
import type { NovelLine } from "../novel-line";
import type { PositionedInlineItem } from "../positioned-inline-item";
import type { SingleGlyphUnit } from "../single-glyph-unit";

/**
 * 1 字ずつ組んだ字。行のほとんどを占めるので、繰り返しになる項目名と範囲を省いて並べる。
 */
type EncodedGlyph = readonly [
  value: string,
  sourceStart: number,
  sourceEnd: number,
  displayStart: number,
  displayEnd: number,
  grapheme: number,
  layoutOffsetEm: number,
  layoutAdvanceEm: number,
  sourceAdvanceEm: number,
  renderOffsetEm: number,
  renderAdvanceEm: number,
  presentation: SingleGlyphUnit["presentation"],
  hanging: 0 | 1,
  fallback: 0 | 1,
];
type EncodedItem = EncodedGlyph | PositionedInlineItem;
type EncodedLine = Omit<NovelLine, "items"> & Readonly<{ items: readonly EncodedItem[] }>;

function encodeItem(item: PositionedInlineItem): EncodedItem {
  // 原稿の字と違う字で描くものは少ないので、並びに項目を増やさず元の形のまま渡す
  if (item.kind !== "glyph" || item.drawnText !== undefined) return item;
  const { range, layoutSpan, renderSpan, sources } = item;
  const [source] = sources;
  if (
    source?.kind !== "exact" ||
    sources.length !== 1 ||
    source.layoutSpan.offsetEm !== layoutSpan.offsetEm
  )
    return item;
  return [
    item.value,
    range.source.start,
    range.source.end,
    range.display.start,
    range.display.end,
    range.graphemes.start,
    layoutSpan.offsetEm,
    layoutSpan.advanceEm,
    source.layoutSpan.advanceEm,
    renderSpan.offsetEm,
    renderSpan.advanceEm,
    item.presentation,
    item.disposition === "hanging" ? 1 : 0,
    item.fallback === true ? 1 : 0,
  ];
}

function isEncodedGlyph(item: EncodedItem): item is EncodedGlyph {
  return Array.isArray(item);
}

function decodeItem(item: EncodedItem): PositionedInlineItem {
  if (!isEncodedGlyph(item)) return item;
  const range = ManuscriptRange.derive({
    source: { start: item[1], end: item[2] },
    display: { start: item[3], end: item[4] },
    graphemes: { start: item[5], end: item[5] + 1 },
  });
  return {
    kind: "glyph",
    value: item[0],
    range,
    sources: [{ kind: "exact", range, layoutSpan: { offsetEm: item[6], advanceEm: item[8] } }],
    layoutSpan: { offsetEm: item[6], advanceEm: item[7] },
    renderSpan: { offsetEm: item[9], advanceEm: item[10] },
    presentation: item[11],
    disposition: item[12] === 1 ? "hanging" : "placed",
    ...(item[13] === 1 ? { fallback: true as const } : {}),
  };
}

function decodeLine(line: EncodedLine): NovelLine {
  return { ...line, items: line.items.map(decodeItem) };
}

/**
 * 行を文字列にする。文字列はスレッドの間を安く渡せ、受け取った側は読むときまで復元を遅らせられる。
 */
export const LineEncoding = {
  encode: (lines: readonly NovelLine[]): string =>
    JSON.stringify(
      lines.map((line): EncodedLine => ({ ...line, items: line.items.map(encodeItem) })),
    ),

  decode: (encoded: string): NovelLine[] => {
    const lines = JSON.parse(encoded) as readonly EncodedLine[];
    return lines.map(decodeLine);
  },
} as const;
