import type { ParsedManuscript } from "../parser/parsed-manuscript";
import type { ManuscriptRange } from "../range/manuscript-range";
import { TextEdit } from "../range/text-edit";

/**
 * ルールの修正を、ソースへの編集に変換する。
 * ルールは表示用テキストを見て判断するので、ルビなどの記法を壊さない位置はここで決める。
 */
export type RuleFixer = Readonly<{
  /**
   * 範囲を置き換える。範囲の途中に記法が挟まるときは null を返す。
   */
  replace: (range: ManuscriptRange, text: string) => TextEdit | null;
  /**
   * 範囲を取り除く。記法の中身が空になるときも null を返す。
   */
  remove: (range: ManuscriptRange) => TextEdit | null;
  /**
   * 範囲の直前に挿入する。範囲が記法の先頭にあれば、記法の外側に挿入する。
   */
  insertBefore: (range: ManuscriptRange, text: string) => TextEdit;
  /**
   * 範囲の直後に挿入する。範囲が記法の末尾にあれば、記法の外側に挿入する。
   */
  insertAfter: (range: ManuscriptRange, text: string) => TextEdit;
}>;

export function createRuleFixer({ source, displayText, annotations }: ParsedManuscript): RuleFixer {
  const replace = (range: ManuscriptRange, text: string): TextEdit | null => {
    const { start, end } = range.source;
    const written = source.slice(start, end);
    if (written === "" || written !== displayText.slice(range.display.start, range.display.end))
      return null;
    return TextEdit.of(start, end, text);
  };

  return {
    replace,
    remove: (range) => {
      const emptiesNotation = annotations.some(
        (annotation) =>
          range.display.start <= annotation.range.display.start &&
          annotation.range.display.end <= range.display.end,
      );
      return emptiesNotation ? null : replace(range, "");
    },
    insertBefore: (range, text) => {
      const position = annotations
        .filter((annotation) => annotation.range.display.start === range.display.start)
        .reduce(
          (earliest, annotation) => Math.min(earliest, annotation.range.source.start),
          range.source.start,
        );
      return TextEdit.of(position, position, text);
    },
    insertAfter: (range, text) => {
      const position = annotations
        .filter((annotation) => annotation.range.display.end === range.display.end)
        .reduce(
          (latest, annotation) => Math.max(latest, annotation.range.source.end),
          range.source.end,
        );
      return TextEdit.of(position, position, text);
    },
  };
}
