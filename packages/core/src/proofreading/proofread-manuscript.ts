import * as v from "valibot";

import type { ComposedManuscript } from "../composer/composed-manuscript";
import { ManuscriptDiagnostic } from "../diagnostic/manuscript-diagnostic";
import { assertNever } from "../internal/assert-never";
import { readonlyArray } from "../internal/schema";
import type { ParsedManuscript } from "../parser/parsed-manuscript";
import { TextEdit } from "../range/text-edit";
import { ManuscriptResult } from "../result/manuscript-result";
import { ValidationIssue } from "../result/validation-issue";
import { interpolate } from "./internal/interpolate";
import type { ProofreadError } from "./proofread-error";
import { resolveConfig } from "./proofreading-config";
import type { EnabledRule, ProofreadingConfig } from "./proofreading-config";
import { ProofreadingReport } from "./proofreading-report";
import type { RuleReport } from "./proofreading-report";
import type { ProofreadingRuleContext } from "./proofreading-rule-context";
import { createRuleFixer } from "./rule-fixer";
import type { RuleFixer } from "./rule-fixer";

type Diagnostics = readonly ManuscriptDiagnostic[];
type ProofreadOutcome = ManuscriptResult<Diagnostics, ProofreadError>;

const reportsSchema = readonlyArray(ProofreadingReport.schema);
const editSchema = v.nullable(TextEdit.schema);

/**
 * ルールを単体で実行し、報告された内容を診断にする。
 * コンポーズ済み専用のルールをパース済みの原稿に対して実行した場合は、単にスキップする。
 * 呼び出し側が、このルールには見えないステージを要求したためである。
 */
function runRule(
  { id, severity, messages, options, rule }: EnabledRule,
  parsed: ParsedManuscript,
  composed: ComposedManuscript | null,
  fixer: RuleFixer,
): ProofreadOutcome {
  const reports: RuleReport[] = [];
  const context: ProofreadingRuleContext = {
    options,
    report: (report) => {
      reports.push(report);
    },
  };

  // サードパーティ製のルールは例外を投げることがある。それはステージの外へ漏らさず、
  // 型付きのエラーとして表に出さなければならない。
  try {
    switch (rule.kind) {
      case "parsed": {
        rule.check(parsed, context);
        break;
      }
      case "composed": {
        if (composed !== null) rule.check(composed, context);
        break;
      }
      default: {
        assertNever(rule);
      }
    }

    const validated = v.safeParse(reportsSchema, reports);
    if (!validated.success)
      return ManuscriptResult.fail({
        kind: "InvalidReport",
        ruleId: id,
        issues: ValidationIssue.from(validated.issues),
      });

    const diagnostics: ManuscriptDiagnostic[] = [];
    for (const { messageId, data, range, fix, suggest } of reports) {
      const template = messages[messageId];
      if (template === undefined)
        return ManuscriptResult.fail({ kind: "UnknownMessageId", ruleId: id, messageId });

      const edits = v.safeParse(v.strictTuple([editSchema, editSchema]), [
        fix?.(fixer) ?? null,
        suggest?.(fixer) ?? null,
      ]);
      if (!edits.success)
        return ManuscriptResult.fail({
          kind: "InvalidReport",
          ruleId: id,
          issues: ValidationIssue.from(edits.issues),
        });
      const [fixEdit, suggestion] = edits.output;

      diagnostics.push(
        ManuscriptDiagnostic.of({
          source: parsed.source,
          origin: { kind: "rule", id },
          severity,
          code: messageId,
          message: interpolate(template, data),
          range,
          fix: fixEdit,
          suggestion,
        }),
      );
    }
    return ManuscriptResult.succeed(diagnostics);
  } catch (cause) {
    return ManuscriptResult.fail({ kind: "RuleThrew", ruleId: id, cause });
  }
}

/**
 * 設定で有効にしたルールを実行し、指摘を原稿の順に返す。
 */
export function proofreadManuscript(
  manuscript: ParsedManuscript | ComposedManuscript,
  config: ProofreadingConfig,
): ProofreadOutcome {
  const enabled = resolveConfig(config);
  if (!enabled.ok) return enabled;

  const composed = "composerId" in manuscript ? manuscript : null;
  const parsed = "composerId" in manuscript ? manuscript.parsed : manuscript;
  const fixer = createRuleFixer(parsed);

  const diagnostics: ManuscriptDiagnostic[] = [];
  for (const rule of enabled.value) {
    const produced = runRule(rule, parsed, composed, fixer);
    if (!produced.ok) return produced;
    diagnostics.push(...produced.value);
  }

  return ManuscriptResult.succeed(diagnostics.sort(ManuscriptDiagnostic.compare));
}
