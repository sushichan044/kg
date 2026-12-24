import type { RuleReport } from "./proofreading-report";

/**
 * 1 回のチェックの間だけルールに渡される。ルールが指摘を出す唯一の手段である。
 */
export type ProofreadingRuleContext<TOptions = unknown> = Readonly<{
  /**
   * 設定で渡されたオプション。`optionsSchema` で検証し、既定値を補ってある。
   */
  options: TOptions;
  report: (report: RuleReport) => void;
}>;
