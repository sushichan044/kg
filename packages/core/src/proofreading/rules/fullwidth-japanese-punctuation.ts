import { defineRule } from "../proofreading-rule";
import { splitDisplayLines } from "./internal/display-line";
import { isBesideJapanese, toFullwidth } from "./internal/halfwidth-punctuation";
import { displayRange } from "./internal/rule-range";

// 前者は和文の約物としてしか存在しない半角形なので、あれば必ず誤りになる
// 後者は欧文では正しいので、和文に隣り合うものだけを誤りとし、`Hello!` は残す
const HALFWIDTH = /[｡､｢｣]|[!?]+/gu;

/**
 * 和文が全角形を求める場面での半角の約物。和文の約物は全角で設計されており、
 * コンポーザーのアキの規則もその前提で書かれている。そのため、半角形は、グリッドに乗らず、
 * その文字クラスが求めるアキも付かない。
 */
export const fullwidthJapanesePunctuationRule = defineRule({
  kind: "parsed",
  meta: {
    description: "日本語の句読点・かぎ括弧・感嘆符・疑問符を全角にする",
    messages: {
      default:
        "半角の「{{ character }}」があります。日本語の句読点・括弧・感嘆符・疑問符は全角にしてください",
    },
  },
  check: (manuscript, { report }) => {
    for (const line of splitDisplayLines(manuscript.displayText)) {
      for (const match of line.text.matchAll(HALFWIDTH)) {
        const character = match[0];
        const end = match.index + character.length;
        if (/^[!?]/u.test(character) && !isBesideJapanese(line.text, match.index, end)) continue;

        const range = displayRange(manuscript, line.start + match.index, line.start + end);
        report({
          range,
          messageId: "default",
          data: { character },
          fix: (fixer) => fixer.replace(range, toFullwidth(character)),
        });
      }
    }
  },
});
