import { builtInRules, recommended } from "@sushichan044/kg-core/lint";
import type { BuiltInRuleEntries, RuleSeverity } from "@sushichan044/kg-core/lint";
import { Fragment } from "react";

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

type ProofreadingSettingsProps = Readonly<{
  /**
   * 勧める設定から変えたルール
   */
  rules: BuiltInRuleEntries;
  onChange: (rules: BuiltInRuleEntries) => void;
}>;

export function ProofreadingSettings({ rules, onChange }: ProofreadingSettingsProps) {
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
    <details className="settings-section">
      <summary>校正のルール</summary>
      <fieldset className="settings-group rule-list">
        <legend className="visually-hidden">使うルール</legend>
        {RULES.map(({ id, description }) => (
          <Fragment key={id}>
            <label>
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
              <label className="select-control">
                <span>使う文字</span>
                <select
                  value={optionsOf(current["kg/dash"])?.preferred ?? "―"}
                  onChange={(event) => {
                    const preferred = DASHES.find(
                      ({ value }) => value === event.currentTarget.value,
                    );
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
              <label className="control">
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
                      onChange({
                        ...rules,
                        "kg/max-arabic-numeral-digits": [digits, { maxDigits }],
                      });
                  }}
                />
              </label>
            ) : null}
          </Fragment>
        ))}
      </fieldset>
    </details>
  );
}
