import * as v from "valibot";

import { FontSizeQ } from "../appearance/font-size-q";
import { readonlyObject } from "../internal/schema";

const finite = () => v.pipe(v.number(), v.finite());
const positive = () => v.pipe(finite(), v.minValue(Number.MIN_VALUE));

const EPSILON = 1e-6;

const TextFrameSchema = v.pipe(
  readonlyObject({
    page: v.literal("first"),
    text: v.string(),
    rightMm: finite(),
    topMm: finite(),
    widthMm: positive(),
    heightMm: positive(),
    fontSizeQ: FontSizeQ.schema,
    linePitchQ: positive(),
    align: v.optional(v.picklist(["start", "center", "end"])),
  }),
  v.check(
    ({ widthMm, heightMm, fontSizeQ }) => Math.min(widthMm, heightMm) + EPSILON >= fontSizeQ / 4,
    "a text frame must hold at least one character",
  ),
);

/**
 * 原稿の本文とは別に、紙面に置く縦組みの文字の枠。題名や著者名に使う。
 *
 * 位置は版面の右上から、左と下へ測る。負の値なら版面の外に出る。見開きの左右どちらのページでも同じ
 * 位置になる。本文は枠を避けないので、`offsets` で行を空けておく。
 *
 * - `text`: 改行で段落を分ける。枠の高さで折り返す。記法は解釈しない。
 * - `linePitchQ`: 行の中心から次の行の中心までの距離。
 * - `align`: 行を枠の天（`start`）、中央、地（`end`）のどこにそろえるか。既定は `start`。
 */
export type TextFrame = v.InferOutput<typeof TextFrameSchema>;

export const TextFrame = {
  schema: TextFrameSchema,

  /**
   * 1 行に入る字数。本文と同じく、行は全角の整数倍の長さにする。
   */
  lineLengthEm: ({ heightMm, fontSizeQ }: TextFrame): number =>
    Math.max(1, Math.floor(heightMm / (fontSizeQ / 4) + EPSILON)),
} as const;
