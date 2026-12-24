import type * as v from "valibot";

import type { ManuscriptRange } from "../../../range/manuscript-range";
import type { RuleReport } from "../../proofreading-report";
import { defineRule } from "../../proofreading-rule";
import type { ParsedProofreadingRule } from "../../proofreading-rule";
import { splitDisplayLines } from "./display-line";
import { displayRange } from "./rule-range";

type LineMatch = Readonly<{ text: string; line: string; range: ManuscriptRange }>;

type MatchRuleOptions = Readonly<{
  description: string;
  pattern: RegExp;
  message: string;
  /**
   * 一致した部分をどう直すか。
   */
  edit?: (match: LineMatch) => Pick<RuleReport, "fix" | "suggest">;
}>;

/**
 * 各表示行をグローバルなパターンで走査し、一致した部分を指摘するルールを作る。
 * テキスト全体ではなく行ごとに照合することで、指摘が改行をまたがなくなる。
 */
export function defineMatchRule({
  description,
  pattern,
  message,
  edit,
}: MatchRuleOptions): ParsedProofreadingRule<v.UndefinedSchema<undefined>> {
  return defineRule({
    kind: "parsed",
    meta: { description, messages: { default: message } },
    check: (manuscript, context) => {
      for (const line of splitDisplayLines(manuscript.displayText)) {
        for (const match of line.text.matchAll(pattern)) {
          const start = line.start + match.index;
          const range = displayRange(manuscript, start, start + match[0].length);
          context.report({
            range,
            messageId: "default",
            ...edit?.({ text: match[0], line: line.text, range }),
          });
        }
      }
    },
  });
}
