import { defineRule } from "../proofreading-rule";
import { splitDisplayLines } from "./internal/display-line";
import { isBesideJapanese, toFullwidth } from "./internal/halfwidth-punctuation";
import { displayRange } from "./internal/rule-range";

// 3 つ以上続くピリオドは `…` の代用であり、kg/ellipsis-character がすでに報告している
const HALFWIDTH = /[,()[\]{}]|(?<!\.)\.{1,2}(?!\.)/gu;

/**
 * 和文に隣り合う、半角の読点・句点・括弧。欧文や数式の一部として正しいこともあり、
 * 全角にすべきかどうか自体が作者の判断なので、修正は提案にとどめる。
 */
export const noHalfwidthNearJapaneseRule = defineRule({
  kind: "parsed",
  meta: {
    description: "日本語の前後にある半角の句読点と括弧を確かめる",
    messages: {
      default: "日本語の前後に半角の「{{ character }}」があります。全角にすべきか確認してください",
    },
  },
  check: (manuscript, { report }) => {
    for (const line of splitDisplayLines(manuscript.displayText)) {
      for (const match of line.text.matchAll(HALFWIDTH)) {
        const character = match[0];
        const end = match.index + character.length;
        if (!isBesideJapanese(line.text, match.index, end)) continue;

        const range = displayRange(manuscript, line.start + match.index, line.start + end);
        report({
          range,
          messageId: "default",
          data: { character },
          suggest: (fixer) => fixer.replace(range, toFullwidth(character)),
        });
      }
    }
  },
});
