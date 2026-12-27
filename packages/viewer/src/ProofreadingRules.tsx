import { builtInRules, recommended } from "@sushichan044/kg-core/lint";
import type { BuiltInRuleEntries, RuleSeverity } from "@sushichan044/kg-core/lint";

import { joinClassNames } from "./class-names";

type RuleId = keyof BuiltInRuleEntries;

const RECOMMENDED: BuiltInRuleEntries = recommended.rules;

const RULES = Object.entries(builtInRules).map(([name, rule]) => ({
  id: `kg/${name}` as RuleId,
  description: rule.meta.description,
}));

const DASHES = [
  { value: "―", label: "―（ダーシ）" },
  { value: "—", label: "—（エムダッシュ）" },
  { value: "─", label: "─（罫線）" },
] as const;

const DEFAULT_MAX_DIGITS = 2;

function severityOf(entry: BuiltInRuleEntries[RuleId]): RuleSeverity {
  if (entry === undefined) return "off";
  return typeof entry === "string" ? entry : entry[0];
}

function optionsOf<TOptions>(
  entry: RuleSeverity | readonly [RuleSeverity] | readonly [RuleSeverity, TOptions] | undefined,
): TOptions | undefined {
  return typeof entry === "object" ? entry[1] : undefined;
}

export type ProofreadingRulesProps = Readonly<{
  /**
   * Kg-core の `recommended` から変えたルール
   */
  rules: BuiltInRuleEntries;
  onChange: (rules: BuiltInRuleEntries) => void;
  className?: string;
}>;

/**
 * 組み込みの校正のルールを選ぶ欄 ルールは kg-core から取るので、増えたルールもそのまま並ぶ
 */
export function ProofreadingRules({ rules, onChange, className }: ProofreadingRulesProps) {
  const current = { ...RECOMMENDED, ...rules };
  const dash = severityOf(current["kg/dash"]);
  const digits = severityOf(current["kg/max-arabic-numeral-digits"]);

  const toggle = (id: RuleId, checked: boolean) => {
    // オプションを残し、もう一度オンにしたときに戻せるようにする
    const recommendedSeverity = severityOf(RECOMMENDED[id]);
    const severity = checked
      ? recommendedSeverity === "off"
        ? "warn"
        : recommendedSeverity
      : "off";
    const options = optionsOf<unknown>(current[id]);
    onChange({ ...rules, [id]: options === undefined ? severity : [severity, options] });
  };

  return (
    <ul className={joinClassNames("kgv-rules", className)}>
      {RULES.map(({ id, description }) => (
        <li key={id}>
          <label className="kgv-rule">
            <input
              type="checkbox"
              checked={severityOf(current[id]) !== "off"}
              onChange={(event) => {
                toggle(id, event.currentTarget.checked);
              }}
            />
            {description}
          </label>
          {id === "kg/dash" && dash !== "off" ? (
            <label className="kgv-rule-option">
              <span>使う文字</span>
              <select
                value={optionsOf(current["kg/dash"])?.preferred ?? "―"}
                onChange={(event) => {
                  const preferred = DASHES.find(({ value }) => value === event.currentTarget.value);
                  if (preferred !== undefined)
                    onChange({ ...rules, "kg/dash": [dash, { preferred: preferred.value }] });
                }}
              >
                {DASHES.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {id === "kg/max-arabic-numeral-digits" && digits !== "off" ? (
            <label className="kgv-rule-option">
              <span>上限の桁数</span>
              <input
                type="number"
                min={1}
                value={
                  optionsOf(current["kg/max-arabic-numeral-digits"])?.maxDigits ??
                  DEFAULT_MAX_DIGITS
                }
                onChange={(event) => {
                  const maxDigits = event.currentTarget.valueAsNumber;
                  if (Number.isInteger(maxDigits) && maxDigits >= 1)
                    onChange({ ...rules, "kg/max-arabic-numeral-digits": [digits, { maxDigits }] });
                }}
              />
            </label>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
