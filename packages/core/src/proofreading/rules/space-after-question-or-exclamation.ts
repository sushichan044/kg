import * as v from "valibot";

import { validAdditionalSentenceEndingMarks } from "../../internal/japanese-punctuation";
import { IDEOGRAPHIC_SPACE } from "../../internal/japanese-spaces";
import { questionOrExclamationSpacings } from "../../internal/question-or-exclamation-spacing";
import { defineRule } from "../proofreading-rule";
import { splitDisplayLines } from "./internal/display-line";
import { displayRange } from "./internal/rule-range";

/**
 * ！や？の連なりそれぞれの後に続くアキ（区切り約物、JLReq 3.1.6）。
 * 区切り約物は句点なしで文を終えるので、句点があれば担っていたはずのアキの代わりに、
 * 全角分の空白を置く。行末や終わり括弧類の直前にある連なりは、
 * すでに後続と区切られているのでアキが不要である。それ以外の位置では、全角空白をちょうど 1 つ取る。
 */
export const spaceAfterQuestionOrExclamationRule = defineRule({
  kind: "parsed",
  meta: {
    description: "！や？の直後に全角スペース1字を置く",
    messages: {
      default: "文末記号の直後には全角スペースか閉じ括弧が必要です",
      "space-width": "文末記号の直後の空白は全角スペース1字にしてください",
      "before-closing-bracket": "閉じ括弧の直前に空白を置くことはできません",
    },
    optionsSchema: v.optional(
      v.strictObject({
        additionalSentenceEndingMarks: v.optional(
          v.pipe(v.string(), v.check(validAdditionalSentenceEndingMarks)),
          "",
        ),
      }),
      {},
    ),
  },
  check: (manuscript, { options: { additionalSentenceEndingMarks }, report }) => {
    for (const line of splitDisplayLines(manuscript.displayText)) {
      const rangeOf = ({ start, end }: Readonly<{ start: number; end: number }>) =>
        displayRange(manuscript, line.start + start, line.start + end);

      for (const spacing of questionOrExclamationSpacings(
        line.text,
        additionalSentenceEndingMarks,
      )) {
        switch (spacing.kind) {
          case "valid": {
            break;
          }
          case "missing": {
            const range = rangeOf(spacing.marks);
            report({
              range,
              messageId: "default",
              fix: (fixer) => fixer.insertAfter(range, IDEOGRAPHIC_SPACE),
            });
            break;
          }
          case "invalid-space": {
            const range = rangeOf(spacing.gap);
            report({
              range,
              messageId: "space-width",
              fix: (fixer) => fixer.replace(range, IDEOGRAPHIC_SPACE),
            });
            break;
          }
          case "before-closing-bracket": {
            const range = rangeOf(spacing.gap);
            report({
              range,
              messageId: "before-closing-bracket",
              fix: (fixer) => fixer.remove(range),
            });
            break;
          }
          default: {
            spacing satisfies never;
          }
        }
      }
    }
  },
});
