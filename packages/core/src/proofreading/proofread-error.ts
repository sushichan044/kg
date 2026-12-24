import { assertNever } from "../internal/assert-never";
import { describeCause } from "../internal/describe-cause";
import type { NamespacedId } from "../namespaced-id";
import type { ValidationIssue } from "../result/validation-issue";

/**
 * 設定を読み、原稿に対してルールを実行する間に起こりうるすべての失敗。
 */
export type ProofreadError =
  | Readonly<{ kind: "UnknownRule"; ruleId: string }>
  | Readonly<{ kind: "InvalidRuleEntry"; ruleId: NamespacedId; issues: readonly ValidationIssue[] }>
  | Readonly<{
      kind: "InvalidRuleOptions";
      ruleId: NamespacedId;
      issues: readonly ValidationIssue[];
    }>
  | Readonly<{
      kind: "InvalidRuleMetadata";
      ruleId: NamespacedId;
      issues: readonly ValidationIssue[];
    }>
  | Readonly<{ kind: "InvalidReport"; ruleId: NamespacedId; issues: readonly ValidationIssue[] }>
  | Readonly<{ kind: "UnknownMessageId"; ruleId: NamespacedId; messageId: string }>
  | Readonly<{ kind: "RuleThrew"; ruleId: NamespacedId; cause: unknown }>;

export const ProofreadError = {
  /**
   * 人が読める形の文字列。呼び出し側が処理を分けたい場合は、代わりに `kind` で分岐する。
   */
  describe: (error: ProofreadError): string => {
    switch (error.kind) {
      case "UnknownRule": {
        return `ルール "${error.ruleId}" は見つかりません`;
      }
      case "InvalidRuleEntry": {
        return `ルール ${error.ruleId} の設定は "off"、"warn"、"error" か、[重大度, オプション] で書いてください`;
      }
      case "InvalidRuleOptions": {
        return `ルール ${error.ruleId} のオプションが不正です: ${joinIssues(error.issues)}`;
      }
      case "InvalidRuleMetadata": {
        return `ルール ${error.ruleId} の metadata が不正です: ${joinIssues(error.issues)}`;
      }
      case "InvalidReport": {
        return `ルール ${error.ruleId} の報告が契約を満たしていません: ${joinIssues(error.issues)}`;
      }
      case "UnknownMessageId": {
        return `ルール ${error.ruleId} が未宣言のメッセージ ID "${error.messageId}" を報告しました`;
      }
      case "RuleThrew": {
        return `ルール ${error.ruleId} が例外を投げました: ${describeCause(error.cause)}`;
      }
      default: {
        return assertNever(error);
      }
    }
  },
} as const;

function joinIssues(issues: readonly ValidationIssue[]): string {
  return issues.map(({ message }) => message).join(", ");
}
