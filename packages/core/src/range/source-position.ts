import type * as v from "valibot";

import { nonNegativeInteger, positiveInteger, readonlyObject } from "../internal/schema";

const SourcePositionSchema = readonlyObject({
  offset: nonNegativeInteger(),
  line: positiveInteger(),
  column: positiveInteger(),
});

/**
 * ソーステキスト上の 1 点。UTF-16 オフセットと、それが位置する 1 始まりの行・列で表す。
 */
export type SourcePosition = v.InferOutput<typeof SourcePositionSchema>;

/**
 * 直前に調べたソースの行頭。診断は同じソースについて続けて作られるので、1 件ごとに先頭から数え直さない。
 */
let latest: Readonly<{ source: string; starts: readonly number[] }> = { source: "", starts: [0] };

function lineStartsOf(source: string): readonly number[] {
  if (latest.source === source) return latest.starts;
  const starts = [0];
  for (const { index, 0: lineBreak } of source.matchAll(/\r\n|\r|\n/gu))
    starts.push(index + lineBreak.length);
  latest = { source, starts };
  return starts;
}

export const SourcePosition = {
  schema: SourcePositionSchema,

  /**
   * CRLF、CR、LF をそれぞれ 1 つの改行として数える。列は行頭からの UTF-16 コード単位数。
   */
  at: (source: string, offset: number): SourcePosition => {
    const starts = lineStartsOf(source);
    let low = 0;
    let high = starts.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if ((starts[middle] ?? Infinity) <= offset) low = middle + 1;
      else high = middle;
    }

    return { offset, line: low, column: offset - (starts[low - 1] ?? 0) + 1 };
  },
} as const;
