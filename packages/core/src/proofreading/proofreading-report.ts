import * as v from "valibot";

import { readonlyObject } from "../internal/schema";
import { ManuscriptRange } from "../range/manuscript-range";
import type { TextEdit } from "../range/text-edit";
import type { RuleFixer } from "./rule-fixer";

const ProofreadingReportSchema = readonlyObject({
  range: ManuscriptRange.schema,
  messageId: v.string(),
  data: v.optional(v.pipe(v.record(v.string(), v.union([v.string(), v.number()])), v.readonly())),
  fix: v.optional(v.function()),
  suggest: v.optional(v.function()),
});

export const ProofreadingReport = { schema: ProofreadingReportSchema } as const;

/**
 * 修正を作る関数。機械的に直せない場合は null を返す。
 */
type CreateEdit = (fixer: RuleFixer) => TextEdit | null;

/**
 * ルールが 1 件の指摘について返すもの。ルールは自分でテキストを整形せず、
 * 宣言済みのメッセージを名前で指定する。重大度は設定が決めるので、ここには含めない。
 */
export type RuleReport = Readonly<{
  range: ManuscriptRange;
  messageId: string;
  data?: Readonly<Record<string, string | number>>;
  /**
   * 書き手に確かめずに適用してよい修正。まとめて直すときに使われる。
   */
  fix?: CreateEdit;
  /**
   * 正しいかどうかが文脈による修正。書き手が 1 件ずつ選んだときだけ適用される。
   */
  suggest?: CreateEdit;
}>;
