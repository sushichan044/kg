import * as v from "valibot";

import { readonlyObject } from "../../internal/schema";
import { defineRule } from "../proofreading-rule";
import { displayRange } from "./internal/rule-range";

/**
 * 1 つの語の 2 通りの表記。`出来る` と `できる` など。日本語の編集では、
 * 2 つの形ではなく 2 つの選択に名前を付ける。語を漢字で書くのが閉じる、かなで書くのが開くであり、
 * フィールド名はここに由来する。どちらを好むかは作品ごとのハウススタイルだが、
 * 1 つの作品の中で両方を使うのは表記ゆれである。
 */
const KanjiOpeningPairSchema = v.pipe(
  readonlyObject({
    closed: v.pipe(v.string(), v.nonEmpty()),
    opened: v.pipe(v.string(), v.nonEmpty()),
  }),
  // 同じ表記は組にならない。
  // ルールが一方に対してもう一方を見つけてしまい、常に警告することになるからである。
  v.check(({ closed, opened }) => closed !== opened, "a pair must hold two different spellings"),
);

const DEFAULT_PAIRS = [
  { closed: "出来る", opened: "できる" },
  { closed: "出来ない", opened: "できない" },
  { closed: "下さい", opened: "ください" },
  { closed: "頂く", opened: "いただく" },
  { closed: "致す", opened: "いたす" },
  { closed: "何故", opened: "なぜ" },
  { closed: "為に", opened: "ために" },
  { closed: "時に", opened: "ときに" },
  { closed: "様に", opened: "ように" },
  { closed: "方が", opened: "ほうが" },
] as const;

/**
 * 原稿がかなでも書いている組すべてについて、漢字表記の最初の出現を報告する。
 * 2 つの表記が意図した使い分けかどうかは作者が判断することなので、勧める設定には含めない。
 */
export const consistentKanjiOpeningRule = defineRule({
  kind: "parsed",
  meta: {
    description: "同じ語の漢字とかなの表記を混ぜない",
    messages: {
      default:
        "「{{ closed }}」と「{{ opened }}」が混在しています。文脈上の使い分けか表記ゆれかを確認してください",
    },
    optionsSchema: v.optional(
      v.strictObject({
        pairs: v.optional(
          v.pipe(v.array(KanjiOpeningPairSchema), v.nonEmpty(), v.readonly()),
          DEFAULT_PAIRS,
        ),
      }),
      {},
    ),
  },
  check: (manuscript, { options: { pairs }, report }) => {
    for (const { closed, opened } of pairs) {
      if (!manuscript.displayText.includes(opened)) continue;

      const index = manuscript.displayText.indexOf(closed);
      if (index === -1) continue;

      report({
        range: displayRange(manuscript, index, index + closed.length),
        messageId: "default",
        data: { closed, opened },
      });
    }
  },
});
