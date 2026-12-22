import type { ParsedGrapheme } from "../../../parser/parsed-grapheme";
import type { ParsedManuscript } from "../../../parser/parsed-manuscript";
import { ManuscriptRange } from "../../../range/manuscript-range";
import type { TextRange } from "../../../range/text-range";

const EMPTY_BOUNDS = { start: 0, end: 0 } as const;

/**
 * 範囲にかかる書記素。書記素は原稿の順に並ぶので、指摘ごとに全体を走査しない。
 */
function coveredBy(
  { graphemes }: ParsedManuscript,
  axis: "display" | "source",
  bounds: TextRange,
): readonly ParsedGrapheme[] {
  let low = 0;
  let high = graphemes.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if ((graphemes[middle]?.range[axis].end ?? 0) <= bounds.start) low = middle + 1;
    else high = middle;
  }
  let end = low;
  while ((graphemes[end]?.range[axis].start ?? Infinity) < bounds.end) end += 1;
  return graphemes.slice(low, end);
}

/**
 * 表示用テキストの範囲を、完全な範囲に変換する。ソースの範囲は、
 * 表示用の範囲を覆う最小の連続した範囲なので、その間でパーサーが取り除いた記法も含む。
 */
export function displayRange(
  manuscript: ParsedManuscript,
  start: number,
  end: number,
): ManuscriptRange {
  const covered = coveredBy(manuscript, "display", { start, end });
  const first = covered[0];
  const last = covered.at(-1);
  if (first === undefined || last === undefined) {
    return ManuscriptRange.of({
      source: EMPTY_BOUNDS,
      display: { start, end },
      graphemes: EMPTY_BOUNDS,
    });
  }

  const merged = ManuscriptRange.merge(covered.map(({ range }) => range));
  return ManuscriptRange.of({
    source: {
      start: first.range.source.start + clampWithin(start - first.range.display.start, first.range),
      end:
        end === last.range.display.end
          ? last.range.source.end
          : last.range.source.start + clampWithin(end - last.range.display.start, last.range),
    },
    display: { start, end },
    graphemes: merged?.graphemes ?? EMPTY_BOUNDS,
  });
}

/**
 * 書記素の内側にある表示用オフセットは、その書記素自身のソースの範囲を超えて対応づけられない。
 */
function clampWithin(offset: number, range: Readonly<{ source: TextRange }>): number {
  return Math.min(offset, range.source.end - range.source.start);
}

/**
 * ソーステキストの範囲を、完全な範囲に変換する。生のソースを検査するルール向け。
 */
export function sourceRange(manuscript: ParsedManuscript, source: TextRange): ManuscriptRange {
  const covered = coveredBy(manuscript, "source", source);
  const enclosing = manuscript.annotations.find(
    ({ range }) => range.source.start <= source.start && range.source.end >= source.end,
  );
  const merged =
    ManuscriptRange.merge(covered.map(({ range }) => range)) ?? enclosing?.range ?? null;

  return ManuscriptRange.of({
    source,
    display: merged?.display ?? EMPTY_BOUNDS,
    graphemes: merged?.graphemes ?? EMPTY_BOUNDS,
  });
}
