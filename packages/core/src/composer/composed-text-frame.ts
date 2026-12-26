import * as v from "valibot";

import { nonNegativeInteger, readonlyArray, readonlyObject } from "../internal/schema";
import { NovelLine } from "./novel-line";
import type { TextFrame } from "./text-frame";

const finite = () => v.pipe(v.number(), v.finite());

const ComposedTextFrameSchema = readonlyObject({
  pageIndex: nonNegativeInteger(),
  rightMm: finite(),
  topMm: finite(),
  cellSizeMm: v.pipe(finite(), v.minValue(0)),
  linePitchMm: v.pipe(finite(), v.minValue(0)),
  lines: readonlyArray(readonlyObject({ offsetEm: finite(), line: NovelLine.schema })),
  overflows: v.boolean(),
});

/**
 * 組んだ枠。`lines` は右から左に `linePitchMm` ずつ並び、`offsetEm` だけ枠の上端から下がる。
 *
 * 行の `range` は枠の文字の中での位置で、原稿の中の位置ではない。
 * `overflows` は、行が枠の幅に収まらないとき `true` になる。はみ出した行も省かない。
 */
export type ComposedTextFrame = v.InferOutput<typeof ComposedTextFrameSchema>;

const ALIGNMENT = { start: 0, center: 0.5, end: 1 } as const;
const EPSILON = 1e-6;

export const ComposedTextFrame = {
  schema: ComposedTextFrameSchema,

  of: (frame: TextFrame, lines: readonly NovelLine[]): ComposedTextFrame => {
    const cellSizeMm = frame.fontSizeQ / 4;
    const linePitchMm = frame.linePitchQ / 4;
    const share = ALIGNMENT[frame.align ?? "start"];
    return {
      pageIndex: 0,
      rightMm: frame.rightMm,
      topMm: frame.topMm,
      cellSizeMm,
      linePitchMm,
      lines: lines.map((line) => ({
        offsetEm: (frame.heightMm / cellSizeMm - line.inlineSizeEm) * share,
        line,
      })),
      overflows: (lines.length - 1) * linePitchMm + cellSizeMm > frame.widthMm + EPSILON,
    };
  },
} as const;
