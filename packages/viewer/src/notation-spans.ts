import type { ManuscriptNotation } from "./manuscript-pipeline";

type TextRange = Readonly<{ start: number; end: number }>;

/**
 * 行の中にある 1 つの記法
 *
 * Slots は書き手が文字を入れる場所で、ルビなら親文字と読み、傍点なら対象の文字である
 * slots のすき間が記号になる
 */
export type NotationSpan = TextRange &
  Readonly<{ kind: "ruby" | "emphasis"; slots: readonly TextRange[] }>;

// 入力の途中で空の親文字や読みがあるものも扱うので、core のパーサーとは別に探す
const PATTERNS: Record<ManuscriptNotation, RegExp> = {
  kakuyomu:
    /《《(?<emphasis>[^《》]*)》》|(?:[｜|](?<base>[^｜|《》]*)|(?<han>\p{Script=Han}+))《(?<reading>[^《》]*)》/dgu,
  pixiv:
    /\[\[rb:\s*(?<base>[^[\]>]*?)\s*>\s?(?<reading>[^[\]>]*?)\s*\]\]|\[\[emphasismark:\s*(?<emphasis>[^[\]>]*?)\s*>[^[\]>]*\]\]/dgu,
};

/**
 * @internal
 */
export function findNotations(line: string, notation: ManuscriptNotation): NotationSpan[] {
  return Array.from(line.matchAll(PATTERNS[notation])).flatMap((match): NotationSpan[] => {
    const groups = match.indices?.groups ?? {};
    const slot = (name: string): TextRange[] => {
      const range = groups[name];
      return range === undefined ? [] : [{ start: range[0], end: range[1] }];
    };
    const span = { start: match.index, end: match.index + match[0].length };

    const emphasis = slot("emphasis");
    if (emphasis.length > 0) return [{ ...span, kind: "emphasis", slots: emphasis }];
    // `｜《読み》` は `《` を文字として書くための記法で、ルビではない
    if (match.groups?.["base"] === "" && match.groups["reading"] !== "") return [];
    return [
      { ...span, kind: "ruby", slots: [...slot("base"), ...slot("han"), ...slot("reading")] },
    ];
  });
}

/**
 * From から to までをまるごと含む記法と、その中の slot の番号を返す
 */
export function notationAt(
  line: string,
  notation: ManuscriptNotation,
  from: number,
  to: number,
): Readonly<{ span: NotationSpan; slot: number }> | null {
  const span = findNotations(line, notation).find(({ start, end }) => start < from && to < end);
  if (span === undefined) return null;
  return { span, slot: span.slots.findIndex(({ start, end }) => start <= from && to <= end) };
}

/**
 * Offset を含むか、offset に接する漢字の連なりを返す
 */
export function hanRunAt(line: string, offset: number): TextRange | null {
  for (const { 0: run, index } of line.matchAll(/\p{Script=Han}+/gu)) {
    if (index < offset && offset <= index + run.length)
      return { start: index, end: index + run.length };
  }
  return null;
}

/**
 * Offset にある記号の反対側の位置を返す 記号に接していなければ null を返す
 */
export function skipMarker(
  line: string,
  notation: ManuscriptNotation,
  offset: number,
  direction: "forward" | "backward",
): number | null {
  for (const { start, end, slots } of findNotations(line, notation)) {
    const edges = [start, ...slots.flatMap((slot) => [slot.start, slot.end]), end];
    for (let index = 0; index < edges.length; index += 2) {
      const before = edges[index] ?? end;
      const after = edges[index + 1] ?? end;
      if (direction === "forward" && before <= offset && offset < after) return after;
      if (direction === "backward" && before < offset && offset <= after) return before;
    }
  }
  return null;
}
