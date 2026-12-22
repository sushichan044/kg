import * as v from "valibot";

import type { ManuscriptRange } from "../range/manuscript-range";
import { CombinedGlyphUnit } from "./combined-glyph-unit";
import { ComposedGlue, ComposedKern, SuppressedInlineItem } from "./composed-inline-item";
import { SingleGlyphUnit } from "./single-glyph-unit";
import { SourcePlacement } from "./source-placement";

const PositionedInlineItemSchema = v.union([
  SingleGlyphUnit.schema,
  CombinedGlyphUnit.schema,
  ComposedGlue.schema,
  ComposedKern.schema,
  SuppressedInlineItem.schema,
]);

export type PositionedInlineItem = v.InferOutput<typeof PositionedInlineItemSchema>;

function isRenderUnit(item: PositionedInlineItem): item is SingleGlyphUnit | CombinedGlyphUnit {
  return item.kind === "glyph" || item.kind === "combined-glyph";
}

export const PositionedInlineItem = {
  schema: PositionedInlineItemSchema,
  isRenderUnit,

  /**
   * 項目が受け持つ原稿の範囲を、1 書記素ずつ返す。原稿に無いアキは空になる。
   */
  sourceRanges: (item: PositionedInlineItem): readonly ManuscriptRange[] => {
    if (isRenderUnit(item)) return item.sources.flatMap(SourcePlacement.ranges);
    return item.kind === "suppressed" || (item.kind === "glue" && item.origin === "source")
      ? [item.range]
      : [];
  },
} as const;
