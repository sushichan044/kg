import type { ParsedGrapheme } from "../../parser/parsed-grapheme";
import type { CompositionRun } from "./composition-run";

const STRAIGHT_QUOTES = new Set(['"', "'"]);

export const StraightQuotes = {
  /**
   * 和文の中の `"` と `'` のうち、閉じる側のもの。
   *
   * 始めと終わりで同じ字を使うので、字だけではどちらの括弧か決まらない。
   * 段落の先頭から数えて、偶数番目を閉じる側とみなす。欧文の中の引用符は欧字として組むので数えない。
   */
  closing: (runs: readonly CompositionRun[]): ReadonlySet<ParsedGrapheme> => {
    const closing = new Set<ParsedGrapheme>();
    const open = new Set<string>();
    for (const { presentation, members } of runs) {
      if (presentation !== "mixed") continue;
      for (const member of members) {
        if (!STRAIGHT_QUOTES.has(member.value)) continue;
        if (open.delete(member.value)) closing.add(member);
        else open.add(member.value);
      }
    }
    return closing;
  },
} as const;
