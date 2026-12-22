import { eastAsianWidth } from "get-east-asian-width";

import { SENTENCE_ENDING_MARKS } from "../internal/japanese-punctuation";
import { graphemeSegmenter } from "../internal/segmenter";
import type { MeasurementRequest } from "./measurement-request";
import type { RunMeasurement } from "./run-measurement";

export type RunMeasurer = (request: MeasurementRequest) => RunMeasurement;

/**
 * East Asian Width では半角だが、本文では全角 1 字分に組む字。
 */
const FULL_EM_MARKS = `${SENTENCE_ENDING_MARKS}⋯`;

function graphemeWidth(grapheme: string): number {
  let width = 1;
  for (const character of grapheme) {
    const codePoint = character.codePointAt(0);
    if (codePoint !== undefined) {
      const characterWidth = FULL_EM_MARKS.includes(character)
        ? 2
        : eastAsianWidth(codePoint, { ambiguousAsWide: true });
      width = Math.max(width, characterWidth);
    }
  }
  return width / 2;
}

/**
 * DOM に依存しない決定的な測定値。幅をまとめて持っていても、
 * 一つのクラスタを共有しているとは限らない。
 */
export const logicalRunMeasurer: RunMeasurer = (request) => {
  const segments = [...graphemeSegmenter.segment(request.text)];
  const advance =
    request.kind === "base" && request.presentation === "upright"
      ? segments.length
      : request.kind === "base" && request.presentation === "tate-chu-yoko"
        ? 1
        : segments.reduce((total, { segment }) => total + graphemeWidth(segment), 0);
  return { kind: "advance", advanceEm: advance * request.scale };
};
