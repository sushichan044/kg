import * as v from "valibot";

import { OPENING_BRACKETS } from "../../internal/japanese-brackets";
import { IDEOGRAPHIC_SPACE, leadingSpaces } from "../../internal/japanese-spaces";
import type { RuleReport } from "../proofreading-report";
import { defineRule } from "../proofreading-rule";
import { isDecorationLine } from "./internal/decoration-line";
import { splitDisplayLines } from "./internal/display-line";
import { displayRange } from "./internal/rule-range";

/**
 * 章や節の見出し。見出しの語の直後で行が終わるか、空白や記号で区切られているものに限る。
 * 「第一章は長い」のような本文まで見出しとみなさないためである。
 */
const HEADING =
  /^(?:第[0-9０-９〇一二三四五六七八九十百]+[部編章節話幕巻回]|序章|終章|間章|幕間|プロローグ|エピローグ|あとがき)(?:$|[\s:：「『（(])/u;

/**
 * 段落の字下げ（JLReq 3.5.1）。日本語の文章は、段落を全角空白（和字間隔）ちょうど 1 つで始める。
 * 始め括弧類で始まる段落には字下げをしない。括弧がすでに二分で組まれており、
 * それ自体が字下げのように読めるからである。
 *
 * 3 つの指摘は、別々のルールではなく 1 つの判断の分岐である。
 * そのため、1 行が 2 つの指摘を同時に受けることはない。
 */
export const paragraphOpeningRule = defineRule({
  kind: "parsed",
  meta: {
    description: "段落の先頭を全角スペース1字で下げる",
    messages: {
      "leading-character": "段落の先頭には全角スペースまたは開き括弧が必要です",
      "indent-width": "段落冒頭の字下げは全角スペース1字にしてください",
      "unexpected-indent": "括弧から始まる段落を字下げすることはできません",
    },
    optionsSchema: v.optional(
      v.strictObject({
        openingBrackets: v.optional(v.pipe(v.string(), v.nonEmpty()), OPENING_BRACKETS),
      }),
      {},
    ),
  },
  check: (manuscript, { options: { openingBrackets }, report }) => {
    for (const line of splitDisplayLines(manuscript.displayText)) {
      if (isDecorationLine(line.text) || HEADING.test(line.text)) continue;

      const indent = leadingSpaces(line.text);
      // 空行、または空白だけの行は、段落を始めない。
      const opening = line.text[indent.length];
      if (opening === undefined) continue;

      const indentRange = displayRange(manuscript, line.start, line.start + indent.length);
      // 見出しのように、意図して字下げを変えた行かもしれない
      const suggest: RuleReport["suggest"] = (fixer) =>
        fixer.replace(indentRange, IDEOGRAPHIC_SPACE);

      if (openingBrackets.includes(opening)) {
        if (indent !== "")
          report({
            range: indentRange,
            messageId: "unexpected-indent",
            fix: (fixer) => fixer.remove(indentRange),
          });
      } else if (!line.text.startsWith(IDEOGRAPHIC_SPACE)) {
        // 行頭の BMP 外の文字は、UTF-16 のコード単位を 2 つ占める。
        const length = (line.text.codePointAt(0) ?? 0) > 0xffff ? 2 : 1;
        const range = displayRange(manuscript, line.start, line.start + length);
        report({
          range,
          messageId: "leading-character",
          suggest:
            indent === "" ? (fixer) => fixer.insertBefore(range, IDEOGRAPHIC_SPACE) : suggest,
        });
      } else if (indent.length !== 1) {
        report({ range: indentRange, messageId: "indent-width", suggest });
      }
    }
  },
});
