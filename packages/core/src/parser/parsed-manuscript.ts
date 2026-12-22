import * as v from "valibot";

import { readonlyArray, readonlyObject } from "../internal/schema";
import { createTrustedValues } from "../internal/trusted-values";
import type { ManuscriptRange } from "../range/manuscript-range";
import { ManuscriptAnnotation } from "./annotation/manuscript-annotation";
import { ParsedGrapheme } from "./parsed-grapheme";

const ParsedManuscriptSchema = readonlyObject({
  source: v.string(),
  displayText: v.string(),
  graphemes: readonlyArray(ParsedGrapheme.schema),
  annotations: readonlyArray(ManuscriptAnnotation.schema),
});

/**
 * サービス固有の記法を取り除いたソーステキストと、ソースへの対応付け。
 */
export type ParsedManuscript = v.InferOutput<typeof ParsedManuscriptSchema>;

const trustedManuscripts = createTrustedValues(ParsedManuscriptSchema);

function rangeFits(range: ManuscriptRange, manuscript: ParsedManuscript): boolean {
  return (
    range.source.end <= manuscript.source.length &&
    range.display.end <= manuscript.displayText.length &&
    range.graphemes.end <= manuscript.graphemes.length
  );
}

function hasValidRubyAssociations(manuscript: ParsedManuscript): boolean {
  const ruby = manuscript.annotations
    .filter((annotation) => annotation.kind === "ruby")
    .sort((left, right) => left.range.graphemes.start - right.range.graphemes.start);

  return ruby.every((annotation, index) => {
    const baseLength = annotation.range.graphemes.end - annotation.range.graphemes.start;
    if (baseLength <= 0) return false;
    if (annotation.reading.kind !== "group" && annotation.reading.segments.length !== baseLength) {
      return false;
    }

    // 始まりの順に並べてあり、どれも長さがあるので、重なりは隣同士を比べれば見つかる
    const next = ruby[index + 1];
    return next === undefined || next.range.graphemes.start >= annotation.range.graphemes.end;
  });
}

function isConsistent(manuscript: ParsedManuscript, source: string): boolean {
  const joined = manuscript.graphemes.map(({ value }) => value).join("");
  const sequential = manuscript.graphemes.every(
    ({ range }, index) =>
      range.graphemes.start === index &&
      range.graphemes.end === index + 1 &&
      rangeFits(range, manuscript),
  );

  return (
    manuscript.source === source &&
    manuscript.displayText === joined &&
    sequential &&
    manuscript.annotations.every(({ range }) => rangeFits(range, manuscript)) &&
    hasValidRubyAssociations(manuscript)
  );
}

const CONTRACT_MESSAGE =
  "parser output must contain consistent source, display, grapheme, and annotation ranges and valid ruby associations";

export const ParsedManuscript = {
  schema: trustedManuscripts.schema,

  /**
   * Core が組み立てた原稿を、以後の境界で形を調べ直さずに通す。
   */
  trust: trustedManuscripts.trust,

  /**
   * パーサーの契約をスキーマとして表したもの。
   * 形に加え、3 つの座標系を整合させるフィールド間の不変条件も含む。
   * 注釈は、パーサーによらず安定した順序で出力される。
   */
  contractFor: (source: string): v.GenericSchema<unknown, ParsedManuscript> =>
    v.pipe(
      trustedManuscripts.schema,
      v.check((manuscript) => isConsistent(manuscript, source), CONTRACT_MESSAGE),
      v.transform((manuscript) =>
        trustedManuscripts.trust({
          ...manuscript,
          annotations: [...manuscript.annotations].sort(ManuscriptAnnotation.compare),
        }),
      ),
    ),
} as const;
