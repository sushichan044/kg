import * as v from "valibot";

import { readonlyArray, readonlyObject } from "../internal/schema";

const OpeningLineSchema = readonlyObject({
  text: v.string(),
  // 本文の文字に対する倍率
  scale: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0.5), v.maxValue(4))),
  align: v.optional(v.picklist(["start", "center", "end"])),
});

/**
 * 書き出しや扉に置く、題や著者名などの 1 項目。長ければ複数の行に折り返す。
 * `scale` を省くと本文と同じ大きさ、`align` を省くと天にそろえる。
 */
export type OpeningLine = v.InferOutput<typeof OpeningLineSchema>;

export const OpeningLine = {
  schema: OpeningLineSchema,
  listSchema: readonlyArray(OpeningLineSchema),
} as const;
