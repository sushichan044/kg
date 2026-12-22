import * as v from "valibot";

import { readonlyObject } from "../internal/schema";
import { renderUnitEntries, validRenderSources } from "./internal/render-unit-contract";

const combinedEntries = {
  ...renderUnitEntries,
  kind: v.literal("combined-glyph"),
  disposition: v.literal("placed"),
};

const CombinedGlyphUnitSchema = v.pipe(
  v.variant("presentation", [
    readonlyObject({
      ...combinedEntries,
      presentation: v.literal("sideways"),
      // 原稿の字（`value`）の代わりに描く字。行末で分けた英単語は、ハイフンを補って描く
      drawnText: v.optional(v.pipe(v.string(), v.nonEmpty())),
    }),
    readonlyObject({
      ...combinedEntries,
      presentation: v.literal("tate-chu-yoko"),
      horizontalText: v.pipe(v.string(), v.nonEmpty()),
      horizontalAdvanceEm: v.pipe(v.number(), v.finite(), v.gtValue(0)),
    }),
  ]),
  v.check(
    (unit) =>
      unit.range.graphemes.end >= unit.range.graphemes.start + 2 && validRenderSources(unit),
  ),
);

/**
 * 分割できない一つの描画命令。構成要素の位置は、個別に確定しているか、共有されている。
 *
 * 縦中横の `horizontalText` は、横に組んで描く文字列。`！？` は `!?` として描く。原稿の文字列は `value` に残る
 * `horizontalAdvanceEm` は、`horizontalText` を横に組んだときの送り幅（本文の全角単位）
 * 縦中横は全角 1 字分に組むので、描画はこの幅を全角 1 字分に縮める
 */
export type CombinedGlyphUnit = v.InferOutput<typeof CombinedGlyphUnitSchema>;

export const CombinedGlyphUnit = { schema: CombinedGlyphUnitSchema } as const;
