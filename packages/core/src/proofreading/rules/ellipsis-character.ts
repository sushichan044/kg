import { defineMatchRule } from "./internal/define-rule";
import { ellipsisFor, markReplacement } from "./internal/replacement";

/**
 * 三点リーダ `…` の代用品。実際の文字だけが全角で組まれ、2 つ並べて 2倍リーダになる。
 * ASCII のピリオドの連なりは、そのどちらでもない。`。` と `・` の連なりは、
 * すでにそれらを数えているルールに任せ、1 つの代用品が二重に報告されないようにする。
 */
export const ellipsisCharacterRule = defineMatchRule({
  description: "三点リーダーに「…」を使う",
  pattern: /\.{3,}|⋯+/gu,
  message: "三点リーダーには「…」を使ってください",
  edit: ({ text, line, range }) =>
    // 「⋯」は 1 つで「…」1 つにあたる
    markReplacement(range, ellipsisFor(text.startsWith(".") ? text.length : text.length * 3), line),
});
