import * as v from "valibot";

import { defineRule } from "../proofreading-rule";
import { splitDisplayLines } from "./internal/display-line";
import { markReplacement } from "./internal/replacement";
import { displayRange } from "./internal/rule-range";

const DASH_LIKE_RUN = /[—–―─━﹣－-]+/gu;

// 1 文字だけの「–」や「－」は、範囲や負の数を表していることがある
const AMBIGUOUS_ALONE = "–﹣－";

function messageIdFor(run: string, preferred: string): "character" | "even-count" | undefined {
  if (run === "-") return undefined;
  if (run !== preferred.repeat(run.length)) return "character";

  return run.length % 2 === 1 ? "even-count" : undefined;
}

/**
 * 小説が組むダッシュは 2倍ダッシュ、すなわち同じ文字を 2 つ並べて、
 * 全角 2 つ分の長さの 1 本の罫線として読ませるものである。
 * 奇数個の連なりが指摘になるのはそのためで、半分が余る。
 * 文字が一致しなければならないのも同じ理由で、同じ文字の繰り返しだけが継ぎ目なくつながる。
 * JLReq がダッシュを分離禁止文字（cl-08）に分類するのも同じ理由による。
 * 対を行の途中で分割してはならない。
 */
export const dashRule = defineRule({
  kind: "parsed",
  meta: {
    description: "ダッシュの文字をそろえ、偶数個で使う",
    messages: {
      character: "ダッシュには「{{ preferred }}」を使ってください",
      "even-count": "連続するダッシュの数は偶数にしてください",
    },
    optionsSchema: v.optional(
      v.strictObject({ preferred: v.optional(v.picklist(["―", "—", "─"]), "―") }),
      {},
    ),
  },
  check: (manuscript, { options: { preferred }, report }) => {
    for (const line of splitDisplayLines(manuscript.displayText)) {
      for (const match of line.text.matchAll(DASH_LIKE_RUN)) {
        const run = match[0];
        const messageId = messageIdFor(run, preferred);
        if (messageId === undefined) continue;

        const start = line.start + match.index;
        const range = displayRange(manuscript, start, start + run.length);
        const length = run.length + (run.length % 2);
        const replacement = markReplacement(range, preferred.repeat(length), line.text);
        report({
          range,
          messageId,
          data: { preferred },
          ...(AMBIGUOUS_ALONE.includes(run) ? { suggest: replacement.fix } : replacement),
        });
      }
    }
  },
});
