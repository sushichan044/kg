import { ComposeError } from "../composer/compose-error";
import { assertNever } from "../internal/assert-never";
import { describeCause } from "../internal/describe-cause";
import type { ValidationIssue } from "../result/validation-issue";
import type { BookContent } from "./book-content";

/**
 * 本を組む間に起こりうる失敗のすべて。`part` は `Book.parts` の中での位置を表す。
 */
export type ComposeBookError =
  | Readonly<{ kind: "InvalidSettings"; issues: readonly ValidationIssue[] }>
  | Readonly<{ kind: "ContentThrew"; content: keyof BookContent; part: number; cause: unknown }>
  | Readonly<{ kind: "InvalidOpening"; part: number; issues: readonly ValidationIssue[] }>
  | Readonly<{ kind: "OpeningTooLong"; part: number }>
  | Readonly<{ kind: "PartFailed"; part: number; error: ComposeError }>;

export const ComposeBookError = {
  /**
   * 人が読むための表現。呼び出し側が失敗に応じて処理を分けるときは、代わりに `kind` で分岐する。
   */
  describe: (error: ComposeBookError): string => {
    switch (error.kind) {
      case "InvalidSettings": {
        return `本の設定が不正です: ${joinIssues(error.issues)}`;
      }
      case "ContentThrew": {
        return `${ordinal(error.part)}の ${error.content} を決める関数が例外を投げました: ${describeCause(error.cause)}`;
      }
      case "InvalidOpening": {
        return `${ordinal(error.part)}の opening を決める関数の結果が不正です: ${joinIssues(error.issues)}`;
      }
      case "OpeningTooLong": {
        return `${ordinal(error.part)}の題と著者名が 1 ページに収まりません`;
      }
      case "PartFailed": {
        return `${ordinal(error.part)}を組めませんでした: ${ComposeError.describe(error.error)}`;
      }
      default: {
        return assertNever(error);
      }
    }
  },
} as const;

function ordinal(part: number): string {
  return `${part + 1} 番目の部分`;
}

function joinIssues(issues: readonly ValidationIssue[]): string {
  return issues.map(({ message }) => message).join(", ");
}
