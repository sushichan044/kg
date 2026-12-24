import type { ManuscriptDiagnostic } from "../diagnostic/manuscript-diagnostic";
import type { ParseError } from "../parser/parse-error";
import { parseManuscript } from "../parser/parse-manuscript";
import type { ParseManuscriptOptions } from "../parser/parse-manuscript";
import { ManuscriptResult } from "../result/manuscript-result";
import type { ProofreadError } from "./proofread-error";
import { proofreadManuscript } from "./proofread-manuscript";
import type { ProofreadingConfig } from "./proofreading-config";

// 修正が互いを打ち消し合うルールの組み合わせで、終わらなくなるのを防ぐ ESLint と同じ回数にしてある
const MAX_PASSES = 10;

/**
 * 指摘の `fix` を原稿に適用する。`suggestion` は適用しない。
 *
 * 範囲が重なるか隣り合う修正は、先にあるものだけを適用する。
 * 残りは、直した原稿をもう一度校正すると改めて指摘される。
 */
export function applyFixes(source: string, diagnostics: readonly ManuscriptDiagnostic[]): string {
  const edits = diagnostics
    .flatMap(({ fix }) => fix ?? [])
    .sort(
      (left, right) => left.range.start - right.range.start || left.range.end - right.range.end,
    );

  let output = "";
  let applied = -1;
  for (const { range, text } of edits) {
    if (range.start <= applied) continue;
    output += source.slice(Math.max(applied, 0), range.start) + text;
    applied = range.end;
  }
  return output + source.slice(Math.max(applied, 0));
}

export type FixedManuscript = Readonly<{
  source: string;
  /**
   * 直したあとの原稿に残る指摘。
   */
  diagnostics: readonly ManuscriptDiagnostic[];
}>;

/**
 * 自動で直せる指摘がなくなるまで、校正と修正を繰り返す。
 * コンポーズ済みの原稿が要るルールは実行しない。
 */
export function fixManuscript(
  source: string,
  config: ProofreadingConfig,
  options: ParseManuscriptOptions = {},
): ManuscriptResult<FixedManuscript, ParseError | ProofreadError> {
  let current = source;
  for (let pass = 0; ; pass += 1) {
    const parsed = parseManuscript(current, options);
    if (!parsed.ok) return parsed;
    const proofread = proofreadManuscript(parsed.value, config);
    if (!proofread.ok) return proofread;

    const next = pass < MAX_PASSES ? applyFixes(current, proofread.value) : current;
    if (next === current)
      return ManuscriptResult.succeed({ source: current, diagnostics: proofread.value });
    current = next;
  }
}
