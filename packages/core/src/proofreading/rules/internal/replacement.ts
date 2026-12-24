import type { ManuscriptRange } from "../../../range/manuscript-range";
import type { RuleReport } from "../../proofreading-report";
import { isDecorationLine } from "./decoration-line";

/**
 * ピリオドや中黒を 3 つで「…」1 つと数え、2倍リーダになるよう偶数個にそろえる。
 */
export function ellipsisFor(length: number): string {
  return "……".repeat(Math.max(1, Math.round(length / 6)));
}

/**
 * 約物の連なりを置き換える修正。記号だけの行は場面の区切りかもしれないので、
 * まとめて直す対象にはせず、書き手に選ばせる。
 */
export function markReplacement(
  range: ManuscriptRange,
  text: string,
  line: string,
): Pick<RuleReport, "fix" | "suggest"> {
  const replace: RuleReport["fix"] = (fixer) => fixer.replace(range, text);
  return isDecorationLine(line) ? { suggest: replace } : { fix: replace };
}
