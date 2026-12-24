import { defineMatchRule } from "./internal/define-rule";
import { ellipsisFor, markReplacement } from "./internal/replacement";

/**
 * 中黒の連続（JLReq の中点類 cl-05）。中黒は項目を区切るものであり、繰り返すのは、ほとんどの場合、
 * 三点リーダの代用である。三点リーダは `kg/ellipsis-character` が正しく扱う。
 */
export const noConsecutiveInterpunctRule = defineMatchRule({
  description: "中黒を連続させない",
  pattern: /・・+/gu,
  message: "中黒が連続しています",
  // 3 つ以上は「…」の代用と言えるが、2 つだけなら打ち間違いかもしれない
  edit: ({ text, line, range }) =>
    text.length >= 3
      ? markReplacement(range, ellipsisFor(text.length), line)
      : { suggest: (fixer) => fixer.replace(range, "……") },
});
