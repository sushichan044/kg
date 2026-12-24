import * as v from "valibot";

import type { ComposedManuscript } from "../composer/composed-manuscript";
import type { ParsedManuscript } from "../parser/parsed-manuscript";
import type { ProofreadingRuleContext } from "./proofreading-rule-context";

const ProofreadingRuleMessagesSchema = v.pipe(v.record(v.string(), v.string()), v.readonly());

/**
 * ルールが報告で名前を挙げられるメッセージテンプレート。メッセージ ID をキーとする。
 */
export type ProofreadingRuleMessages = v.InferOutput<typeof ProofreadingRuleMessagesSchema>;

export const ProofreadingRuleMessages = { schema: ProofreadingRuleMessagesSchema } as const;

export type RuleOptionsSchema = v.GenericSchema<unknown>;

type ProofreadingRuleMeta<TSchema extends RuleOptionsSchema = RuleOptionsSchema> = Readonly<{
  /**
   * ルールの一覧に表示する短い説明。
   */
  description: string;
  messages: ProofreadingRuleMessages;
  /**
   * オプションの形と既定値。省略したルールはオプションを受け取らない。
   */
  optionsSchema?: TSchema;
}>;

/**
 * パース済みの原稿だけを必要とするルール。`kind` は `meta` の中ではなくルール自体に置く。
 * これにより、ランナーはキャストなしで正しい `check` のシグネチャに絞り込める。
 */
export type ParsedProofreadingRule<TSchema extends RuleOptionsSchema = RuleOptionsSchema> =
  Readonly<{
    kind: "parsed";
    meta: ProofreadingRuleMeta<TSchema>;
    // 引数の狭いルールも設定に登録できるよう、関数のプロパティではなくメソッドとして宣言する
    check(
      manuscript: ParsedManuscript,
      context: ProofreadingRuleContext<v.InferOutput<TSchema>>,
    ): void;
  }>;

/**
 * コンポーズ済みの原稿を必要とするルール。配置に依存する指摘のためのものである。
 * パース済みの原稿だけを校正するときは実行されない。
 */
export type ComposedProofreadingRule<
  TComposed extends ComposedManuscript = ComposedManuscript,
  TSchema extends RuleOptionsSchema = RuleOptionsSchema,
> = Readonly<{
  kind: "composed";
  meta: ProofreadingRuleMeta<TSchema>;
  check(manuscript: TComposed, context: ProofreadingRuleContext<v.InferOutput<TSchema>>): void;
}>;

export type ProofreadingRule = ParsedProofreadingRule | ComposedProofreadingRule;

/**
 * 校正ルールを定義する。`context.options` の型は `optionsSchema` から決まる。
 */
export function defineRule<const TSchema extends RuleOptionsSchema = v.UndefinedSchema<undefined>>(
  rule: ParsedProofreadingRule<TSchema>,
): ParsedProofreadingRule<TSchema>;
export function defineRule<
  TComposed extends ComposedManuscript,
  const TSchema extends RuleOptionsSchema = v.UndefinedSchema<undefined>,
>(rule: ComposedProofreadingRule<TComposed, TSchema>): ComposedProofreadingRule<TComposed, TSchema>;
export function defineRule(rule: ProofreadingRule): ProofreadingRule {
  return rule;
}
