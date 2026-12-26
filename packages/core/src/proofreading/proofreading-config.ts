import * as v from "valibot";

import type { DiagnosticSeverity } from "../diagnostic/diagnostic-severity";
import { NamespacedId } from "../namespaced-id";
import { ManuscriptResult } from "../result/manuscript-result";
import { ValidationIssue } from "../result/validation-issue";
import type { ProofreadError } from "./proofread-error";
import { ProofreadingRuleMessages } from "./proofreading-rule";
import type { ProofreadingRule, RuleOptionsSchema } from "./proofreading-rule";
import { builtInRules } from "./rules/built-in-rules";

const RuleSeveritySchema = v.picklist(["off", "warn", "error"]);

const RuleEntrySchema = v.union([
  RuleSeveritySchema,
  v.strictTuple([RuleSeveritySchema]),
  v.strictTuple([RuleSeveritySchema, v.unknown()]),
]);

export type RuleSeverity = v.InferOutput<typeof RuleSeveritySchema>;

/**
 * ルール 1 つの設定。重大度だけか、重大度とオプションの組で書く。
 */
export type RuleEntry<TOptions = unknown> =
  | RuleSeverity
  | readonly [RuleSeverity]
  | readonly [RuleSeverity, TOptions];

/**
 * 自作のルールをまとめたもの。設定では `名前空間/ルール名` で指定する。
 */
export type ProofreadingPlugin = Readonly<{ rules: Readonly<Record<string, ProofreadingRule>> }>;

type Plugins = Readonly<Record<string, ProofreadingPlugin>>;

const BUILT_IN_PLUGINS = { kg: { rules: builtInRules } } as const satisfies Plugins;

type EntryOf<TRule> = TRule extends {
  meta: { optionsSchema?: infer TSchema extends RuleOptionsSchema | undefined };
}
  ? RuleEntry<v.InferInput<NonNullable<TSchema>>>
  : RuleEntry;

type EntriesOf<TNamespace extends string, TRules> = Readonly<{
  [TName in keyof TRules & string as `${TNamespace}/${TName}`]?: EntryOf<TRules[TName]>;
}>;

/**
 * 組み込みのルールの設定。関数を含まないので、保存や Worker への受け渡しがそのままできる。
 */
export type BuiltInRuleEntries = EntriesOf<"kg", typeof builtInRules>;

type PluginRuleEntries<TPlugins extends Plugins> = {
  [TNamespace in keyof TPlugins & string]: (
    entries: EntriesOf<TNamespace, TPlugins[TNamespace]["rules"]>,
  ) => void;
}[keyof TPlugins & string] extends (entries: infer TEntries) => void
  ? TEntries
  : unknown;

/**
 * どのルールを、どの重大度とオプションで実行するか。ここに書かれていないルールは実行しない。
 */
export type ProofreadingConfig = Readonly<{
  plugins?: Plugins;
  rules: Readonly<Record<string, RuleEntry>>;
}>;

/**
 * ルール名とオプションを型で確かめながら設定を書く。
 */
export function defineConfig<const TPlugins extends Plugins = Record<never, never>>(
  config: Readonly<{
    plugins?: TPlugins;
    rules: BuiltInRuleEntries & PluginRuleEntries<TPlugins>;
  }>,
): ProofreadingConfig {
  return config;
}

/**
 * 小説の原稿一般に勧める設定。
 *
 * 答えが作品の方針によるルール（数字の幅、漢字で書くかかなで書くか）は含めない。
 */
export const recommended = {
  rules: {
    "kg/paragraph-opening": "error",
    "kg/punctuation-before-closing-quote": "error",
    "kg/space-after-question-or-exclamation": "error",
    "kg/even-ellipsis": "error",
    "kg/dash": "error",
    "kg/ellipsis-character": "error",
    "kg/no-consecutive-punctuation": "error",
    "kg/no-consecutive-interpunct": "error",
    "kg/minus-before-number": "error",
    "kg/max-arabic-numeral-digits": "error",
    "kg/fullwidth-japanese-punctuation": "error",
    "kg/no-halfwidth-near-japanese": "warn",
    "kg/variant-character": "error",
  },
} as const satisfies { rules: BuiltInRuleEntries };

/**
 * 設定を検証し終えた、実行するルール。
 */
export type EnabledRule = Readonly<{
  id: NamespacedId;
  severity: DiagnosticSeverity;
  messages: ProofreadingRuleMessages;
  options: unknown;
  rule: ProofreadingRule;
}>;

function findRule(plugins: Plugins, id: NamespacedId): ProofreadingRule | undefined {
  const [namespace = "", name = ""] = id.split("/");
  const rules = Object.hasOwn(plugins, namespace) ? plugins[namespace]?.rules : undefined;
  return rules !== undefined && Object.hasOwn(rules, name) ? rules[name] : undefined;
}

function resolveRule(
  plugins: Plugins,
  ruleId: string,
  raw: unknown,
): ManuscriptResult<EnabledRule | null, ProofreadError> {
  const id = NamespacedId.parse(ruleId);
  const rule = id === undefined ? undefined : findRule(plugins, id);
  // 止めるルールも名前は確かめる。綴りを間違えると、止めたつもりのルールが動き続けるからである
  if (id === undefined || rule === undefined)
    return ManuscriptResult.fail({ kind: "UnknownRule", ruleId });

  const entry = v.safeParse(RuleEntrySchema, raw);
  if (!entry.success)
    return ManuscriptResult.fail({
      kind: "InvalidRuleEntry",
      ruleId: id,
      issues: ValidationIssue.from(entry.issues),
    });
  const [severity, given] = typeof entry.output === "string" ? [entry.output] : entry.output;
  if (severity === "off") return ManuscriptResult.succeed(null);

  const options = v.safeParse(rule.meta.optionsSchema ?? v.undefined(), given);
  if (!options.success)
    return ManuscriptResult.fail({
      kind: "InvalidRuleOptions",
      ruleId: id,
      issues: ValidationIssue.from(options.issues),
    });

  const messages = v.safeParse(ProofreadingRuleMessages.schema, rule.meta.messages);
  if (!messages.success)
    return ManuscriptResult.fail({
      kind: "InvalidRuleMetadata",
      ruleId: id,
      issues: ValidationIssue.from(messages.issues),
    });

  return ManuscriptResult.succeed({
    id,
    severity: severity === "warn" ? "warning" : "error",
    messages: messages.output,
    options: options.output,
    rule,
  });
}

export function resolveConfig(
  config: ProofreadingConfig,
): ManuscriptResult<readonly EnabledRule[], ProofreadError> {
  const plugins: Plugins = { ...config.plugins, ...BUILT_IN_PLUGINS };
  const enabled: EnabledRule[] = [];
  for (const [ruleId, entry] of Object.entries(config.rules)) {
    const resolved = resolveRule(plugins, ruleId, entry);
    if (!resolved.ok) return resolved;
    if (resolved.value !== null) enabled.push(resolved.value);
  }
  return ManuscriptResult.succeed(enabled);
}

/**
 * 保存しておいた組み込みのルールの設定を読み戻す。
 *
 * 使えない設定が 1 つでも混ざると校正の全体が失敗するので、今の kg に無いルールや、値の正しくない設定は捨てる。
 */
export function restoreRules(value: unknown): BuiltInRuleEntries {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(([id, entry]) => resolveRule(BUILT_IN_PLUGINS, id, entry).ok),
  );
}
