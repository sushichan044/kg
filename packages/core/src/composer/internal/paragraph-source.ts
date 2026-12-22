import type { ManuscriptAnnotation } from "../../parser/annotation/manuscript-annotation";
import type { ParsedGrapheme } from "../../parser/parsed-grapheme";
import type { ParsedManuscript } from "../../parser/parsed-manuscript";
import { ManuscriptRange } from "../../range/manuscript-range";
import type { RangeOffset } from "../../range/manuscript-range";
import { LineSettings } from "./line-settings";

/**
 * 原稿から切り出した 1 段落。`key` は、行の設定と、段落の中での位置に直した文字と注釈をすべて表す。
 * 同じ `key` の段落は、原稿のどこにあっても同じ行に組める。
 */
export type ParagraphSource = Readonly<{
  key: string;
  lineSettings: LineSettings;
  origin: RangeOffset;
  graphemes: readonly ParsedGrapheme[];
  annotations: readonly ManuscriptAnnotation[];
}>;

export const LINE_BREAKS: ReadonlySet<string> = new Set(["\n", "\r", "\r\n"]);
const START: RangeOffset = { source: 0, display: 0, graphemes: 0 };

type Bounds = Readonly<{ start: number; end: number }>;

function paragraphBounds(graphemes: readonly ParsedGrapheme[]): Bounds[] {
  const bounds: Bounds[] = [];
  let start = 0;
  for (const [index, { value }] of graphemes.entries()) {
    if (!LINE_BREAKS.has(value)) continue;
    bounds.push({ start, end: index });
    start = index + 1;
  }
  // 末尾の改行のあとに空の段落を作らない。空の原稿は 1 つの空の段落になる
  if (start < graphemes.length || bounds.length === 0)
    bounds.push({ start, end: graphemes.length });
  return bounds;
}

/**
 * 注釈を、かかっている段落へ配る。段落をまたぐ注釈は、かかるすべての段落に入る。
 */
function annotationsByParagraph(
  annotations: readonly ManuscriptAnnotation[],
  paragraphs: readonly Bounds[],
): ReadonlyMap<number, readonly ManuscriptAnnotation[]> {
  const found = new Map<number, ManuscriptAnnotation[]>();
  for (const annotation of annotations) {
    const { start, end } = annotation.range.graphemes;
    let low = 0;
    let high = paragraphs.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if ((paragraphs[middle]?.end ?? 0) <= start) low = middle + 1;
      else high = middle;
    }
    for (let index = low; (paragraphs[index]?.start ?? Infinity) < end; index += 1) {
      const covering = found.get(index);
      if (covering === undefined) found.set(index, [annotation]);
      else covering.push(annotation);
    }
  }
  return found;
}

function opposite(offset: RangeOffset): RangeOffset {
  return {
    source: -offset.source,
    display: -offset.display,
    graphemes: -offset.graphemes,
  };
}

/**
 * 文字を並べたものに、並びから決まらない位置だけを添える。記法を取り除いた箇所や、
 * 複数の UTF-16 コード単位から成る書記素がこれに当たる。
 */
function keyOf(
  graphemes: readonly ParsedGrapheme[],
  annotations: readonly ManuscriptAnnotation[],
  origin: RangeOffset,
): string {
  let text = "";
  let sourceDrift = 0;
  const irregular: number[] = [];
  for (const [index, { value, range }] of graphemes.entries()) {
    const at = text.length;
    const sourceStart = range.source.start - origin.source;
    const sourceEnd = range.source.end - origin.source;
    const displayStart = range.display.start - origin.display;
    const displayEnd = range.display.end - origin.display;
    const graphemeStart = range.graphemes.start - origin.graphemes;
    const graphemeEnd = range.graphemes.end - origin.graphemes;
    if (
      value.length !== 1 ||
      sourceStart !== at + sourceDrift ||
      sourceEnd !== sourceStart + 1 ||
      displayStart !== at ||
      displayEnd !== at + 1 ||
      graphemeStart !== index ||
      graphemeEnd !== index + 1
    ) {
      irregular.push(
        index,
        value.length,
        sourceStart,
        sourceEnd,
        displayStart,
        displayEnd,
        graphemeStart,
        graphemeEnd,
      );
      sourceDrift = sourceEnd - at - value.length;
    }
    text += value;
  }
  const back = opposite(origin);
  const relative = annotations.map((annotation) => ({
    ...annotation,
    range: ManuscriptRange.shift(annotation.range, back),
  }));
  return `${text}\n${irregular.join(",")}\n${relative.length === 0 ? "" : JSON.stringify(relative)}`;
}

export const ParagraphSource = {
  collect: (
    { graphemes, annotations }: ParsedManuscript,
    lineSettings: LineSettings,
  ): ParagraphSource[] => {
    const settingsKey = LineSettings.keyOf(lineSettings);
    const paragraphs = paragraphBounds(graphemes);
    const covering = annotationsByParagraph(annotations, paragraphs);
    return paragraphs.map(({ start, end }, index) => {
      const members = graphemes.slice(start, end);
      const first = members[0];
      const origin =
        first === undefined
          ? START
          : {
              source: first.range.source.start,
              display: first.range.display.start,
              graphemes: first.range.graphemes.start,
            };
      const own = covering.get(index) ?? [];
      return {
        key: `${settingsKey}\n${keyOf(members, own, origin)}`,
        lineSettings,
        origin,
        graphemes: members,
        annotations: own,
      };
    });
  },

  /**
   * 段落の先頭を原点とする、段落だけの原稿。
   */
  isolate: (
    { origin, graphemes, annotations }: ParagraphSource,
    displayText: string,
  ): ParsedManuscript => {
    const back = opposite(origin);
    const last = graphemes.at(-1);
    const text =
      last === undefined ? "" : displayText.slice(origin.display, last.range.display.end);
    return {
      source: "",
      displayText: text,
      graphemes: graphemes.map(({ value, range }) => ({
        value,
        range: ManuscriptRange.shift(range, back),
      })),
      annotations: annotations.map((annotation) => ({
        ...annotation,
        range: ManuscriptRange.shift(annotation.range, back),
      })),
    };
  },
} as const;
