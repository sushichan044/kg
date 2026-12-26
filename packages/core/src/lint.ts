export { proofreadManuscript } from "./proofreading/proofread-manuscript";
export { applyFixes, fixManuscript } from "./proofreading/fix-manuscript";
export type { FixedManuscript } from "./proofreading/fix-manuscript";
export { ProofreadError } from "./proofreading/proofread-error";

export { defineConfig, recommended, restoreRules } from "./proofreading/proofreading-config";
export type {
  BuiltInRuleEntries,
  ProofreadingConfig,
  ProofreadingPlugin,
  RuleEntry,
  RuleSeverity,
} from "./proofreading/proofreading-config";
export { builtInRules } from "./proofreading/rules/built-in-rules";

export { defineRule } from "./proofreading/proofreading-rule";
export type {
  ComposedProofreadingRule,
  ParsedProofreadingRule,
  ProofreadingRule,
} from "./proofreading/proofreading-rule";
export type { ProofreadingRuleContext } from "./proofreading/proofreading-rule-context";
export type { RuleReport } from "./proofreading/proofreading-report";
export type { RuleFixer } from "./proofreading/rule-fixer";
