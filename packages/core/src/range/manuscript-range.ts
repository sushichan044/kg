import * as v from "valibot";

import { readonlyObject } from "../internal/schema";
import { DisplayRange } from "./display-range";
import { GraphemeRange } from "./grapheme-range";
import { SourceRange } from "./source-range";

const ManuscriptRangeSchema = readonlyObject({
  source: SourceRange.schema,
  display: DisplayRange.schema,
  graphemes: GraphemeRange.schema,
});

/**
 * 同じ範囲を、パイプラインが相互に対応づける 3 つの座標系すべてで表したもの。
 */
export type ManuscriptRange = v.InferOutput<typeof ManuscriptRangeSchema>;

type Bounds = Readonly<{ start: number; end: number }>;

type ManuscriptRangeInput = Readonly<{
  source: Bounds;
  display: Bounds;
  graphemes: Bounds;
}>;

/**
 * 範囲を動かす量。座標系ごとに異なるのは、記法の文字がソースにしか無いからである。
 */
export type RangeOffset = Readonly<{ source: number; display: number; graphemes: number }>;

function extend(target: { start: number; end: number }, bounds: Bounds): void {
  target.start = Math.min(target.start, bounds.start);
  target.end = Math.max(target.end, bounds.end);
}

function brand(range: ManuscriptRangeInput): ManuscriptRange {
  return range as ManuscriptRange;
}

export const ManuscriptRange = {
  schema: ManuscriptRangeSchema,

  /**
   * Core 自身が計算した範囲にブランドを付ける。失敗を返さず例外を投げる。
   * 入力は core 自身の算術から来るので、境界違反は呼び出し側の不正なデータではなく、
   * ここのバグだからである。
   */
  of: (input: ManuscriptRangeInput): ManuscriptRange => v.parse(ManuscriptRangeSchema, input),

  /**
   * 検証済みの範囲だけから計算した範囲にブランドを付ける。字ごとに呼ばれる箇所で、
   * スキーマを通す時間を省くために使う。
   */
  derive: brand,

  merge: (ranges: ReadonlyArray<ManuscriptRange | null>): ManuscriptRange | null => {
    const present = ranges.filter((range) => range !== null);
    const [first] = present;
    if (first === undefined) return null;
    if (present.length === 1) return first;

    const source = { start: first.source.start, end: first.source.end };
    const display = { start: first.display.start, end: first.display.end };
    const graphemes = { start: first.graphemes.start, end: first.graphemes.end };
    for (const range of present) {
      extend(source, range.source);
      extend(display, range.display);
      extend(graphemes, range.graphemes);
    }
    return brand({ source, display, graphemes });
  },

  /**
   * 段落の中での位置と原稿の中での位置を行き来するために、範囲を平行に動かす。
   */
  shift: (range: ManuscriptRange, offset: RangeOffset): ManuscriptRange =>
    brand({
      source: {
        start: range.source.start + offset.source,
        end: range.source.end + offset.source,
      },
      display: {
        start: range.display.start + offset.display,
        end: range.display.end + offset.display,
      },
      graphemes: {
        start: range.graphemes.start + offset.graphemes,
        end: range.graphemes.end + offset.graphemes,
      },
    }),

  overlaps: (range: ManuscriptRange, other: ManuscriptRange): boolean =>
    range.graphemes.start < other.graphemes.end && range.graphemes.end > other.graphemes.start,
} as const;
