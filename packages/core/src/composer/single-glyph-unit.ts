import * as v from "valibot";

import { readonlyObject } from "../internal/schema";
import { renderUnitEntries, validRenderSources } from "./internal/render-unit-contract";

const SingleGlyphUnitSchema = v.pipe(
  readonlyObject({
    ...renderUnitEntries,
    kind: v.literal("glyph"),
    presentation: v.picklist(["mixed", "upright", "sideways"]),
    // 組版時に確定した字形の向き。以前に組版したデータでは省略される。
    orientation: v.optional(v.picklist(["upright", "sideways"])),
    disposition: v.picklist(["placed", "hanging"]),
    // 同梱フォントに字形が無く、ブラウザーの代替フォントで描かれる
    fallback: v.optional(v.literal(true)),
  }),
  v.check(
    (unit) =>
      unit.range.graphemes.end === unit.range.graphemes.start + 1 && validRenderSources(unit),
  ),
  v.check((unit) => unit.disposition !== "hanging" || unit.layoutSpan.advanceEm === 0),
);

export type SingleGlyphUnit = v.InferOutput<typeof SingleGlyphUnitSchema>;

export const SingleGlyphUnit = { schema: SingleGlyphUnitSchema } as const;
