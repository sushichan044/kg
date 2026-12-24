import * as v from "valibot";

import { defineRule } from "../proofreading-rule";
import { splitDisplayLines } from "./internal/display-line";
import { displayRange } from "./internal/rule-range";

const DEFAULT_MAX_DIGITS = 2;

// 整数部と小数部は別々に数える。
const NUMBER = /([0-9０-９]+)(?:[.．]([0-9０-９]+))?/gu;

/**
 * 縦組のアラビア数字。短い連なりは縦中横（JLReq 3.2.5）として組まれ、全角の枠の中に正立するが、
 * 長い連なりは枠に収まらず、横倒しになるか、枠をまたいで分割される。通常の上限は 2 桁で、
 * それを超える数は小説では漢数字で表記する。
 */
export const maxArabicNumeralDigitsRule = defineRule({
  kind: "parsed",
  meta: {
    description: "アラビア数字の桁数を抑える",
    messages: { default: "{{ maxDigits }}桁を超えるアラビア数字が使われています" },
    optionsSchema: v.optional(
      v.strictObject({
        maxDigits: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1)), DEFAULT_MAX_DIGITS),
      }),
      {},
    ),
  },
  check: (manuscript, { options: { maxDigits }, report }) => {
    for (const line of splitDisplayLines(manuscript.displayText)) {
      for (const match of line.text.matchAll(NUMBER)) {
        const [number, integer = "", fraction = ""] = match;
        if (Math.max(integer.length, fraction.length) <= maxDigits) continue;
        const start = line.start + match.index;
        report({
          range: displayRange(manuscript, start, start + number.length),
          messageId: "default",
          data: { maxDigits },
        });
      }
    }
  },
});
