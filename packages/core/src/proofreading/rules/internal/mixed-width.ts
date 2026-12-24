import type * as v from "valibot";

import { defineRule } from "../../proofreading-rule";
import type { ParsedProofreadingRule } from "../../proofreading-rule";
import { displayRange } from "./rule-range";

type MixedWidthRuleOptions = Readonly<{
  description: string;
  message: string;
  /**
   * 両方のパターンは非グローバルでなければならない。ルールが求めるのは最初の出現だけだからである。
   */
  halfwidth: RegExp;
  fullwidth: RegExp;
}>;

/**
 * 1 つの文字クラスの両方の幅を、原稿が使っているときに指摘するルールを作る。
 * 最初の半角の出現に対する 1 件の指摘で、混在した文字をすべて列挙した一覧と同じことが伝わる。
 */
export function defineMixedWidthRule({
  description,
  message,
  halfwidth,
  fullwidth,
}: MixedWidthRuleOptions): ParsedProofreadingRule<v.UndefinedSchema<undefined>> {
  return defineRule({
    kind: "parsed",
    meta: { description, messages: { default: message } },
    check: (manuscript, context) => {
      const found = halfwidth.exec(manuscript.displayText);
      const counterpart = fullwidth.exec(manuscript.displayText);
      if (found === null || counterpart === null) return;

      context.report({
        range: displayRange(manuscript, found.index, found.index + found[0].length),
        messageId: "default",
        data: { halfwidth: found[0], fullwidth: counterpart[0] },
      });
    },
  });
}
