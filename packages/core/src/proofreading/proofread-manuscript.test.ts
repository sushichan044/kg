import * as v from "valibot";
import { describe, expect, test } from "vite-plus/test";

import { composeManuscript } from "../composer/compose-manuscript";
import { NovelCompositionSettings } from "../composer/composition-settings";
import { novelComposer } from "../composer/novel-composer";
import type { NovelComposedManuscript } from "../composer/novel-composer";
import { parseManuscript } from "../parser/parse-manuscript";
import { proofreadManuscript } from "./proofread-manuscript";
import { defineConfig, recommended, restoreRules } from "./proofreading-config";
import { defineRule } from "./proofreading-rule";
import type { ProofreadingRule } from "./proofreading-rule";

function parsed(source: string) {
  const result = parseManuscript(source);
  expect.assert(result.ok, "fixture did not parse");

  return result.value;
}

function composed(source: string): NovelComposedManuscript {
  const result = composeManuscript(parsed(source), {
    composer: novelComposer,
    settings: NovelCompositionSettings.defaults,
  });
  expect.assert(result.ok, "fixture did not compose");

  return result.value;
}

function withRule(rule: ProofreadingRule) {
  return { plugins: { example: { rules: { rule } } }, rules: { "example/rule": "error" } } as const;
}

describe("proofreadManuscript", () => {
  test("runs the built-in rules and derives raw locations across CRLF", () => {
    const result = proofreadManuscript(parsed("　正常\r\n問題"), recommended);

    expect.assert(result.ok, "expected proofreadManuscript to succeed");
    expect(result.value).toHaveLength(1);
    expect(result.value[0]).toMatchObject({
      origin: { kind: "rule", id: "kg/paragraph-opening" },
      severity: "error",
      range: { source: { start: 5, end: 6 } },
      location: { start: { offset: 5, line: 2, column: 1 } },
    });
  });

  test("lets a custom rule report by message ID and range", () => {
    const rule = defineRule({
      kind: "parsed",
      meta: { description: "", messages: { first: "先頭は {{ value }} です" } },
      check: (manuscript, context) => {
        const firstGrapheme = manuscript.graphemes[0];
        expect.assert(firstGrapheme !== undefined, "manuscript has no first grapheme");

        context.report({
          range: firstGrapheme.range,
          messageId: "first",
          data: { value: firstGrapheme.value },
        });
      },
    });

    expect(proofreadManuscript(parsed("本文"), withRule(rule))).toMatchObject({
      ok: true,
      value: [{ message: "先頭は 本 です", origin: { id: "example/rule" } }],
    });
  });

  test("gives the findings of a rule the severity in the config", () => {
    const manuscript = parsed("　そう―ですか");

    const warned = proofreadManuscript(manuscript, { rules: { "kg/dash": "warn" } });
    const failed = proofreadManuscript(manuscript, { rules: { "kg/dash": ["error"] } });

    expect(warned).toMatchObject({ ok: true, value: [{ severity: "warning" }] });
    expect(failed).toMatchObject({ ok: true, value: [{ severity: "error" }] });
  });

  test("lets a later entry turn off a recommended rule", () => {
    const config = defineConfig({ rules: { ...recommended.rules, "kg/paragraph-opening": "off" } });

    expect(proofreadManuscript(parsed("本文"), config)).toMatchObject({ ok: true, value: [] });
  });

  test.each(["kg/dahs", "dash", "unknown/dash", "kg/toString"])(
    "rejects the unknown rule %s even when it is off",
    (ruleId) => {
      expect(proofreadManuscript(parsed("本文"), { rules: { [ruleId]: "off" } })).toEqual({
        ok: false,
        error: { kind: "UnknownRule", ruleId },
      });
    },
  );

  test("rejects a severity that does not exist", () => {
    const rules = JSON.parse('{"kg/dash":"warning"}');

    expect(proofreadManuscript(parsed("本文"), { rules })).toMatchObject({
      ok: false,
      error: { kind: "InvalidRuleEntry", ruleId: "kg/dash" },
    });
  });

  test("passes a custom rule its options, filled in with the defaults", () => {
    const seen: unknown[] = [];
    const rule = defineRule({
      kind: "parsed",
      meta: {
        description: "",
        messages: {},
        optionsSchema: v.optional(v.strictObject({ limit: v.optional(v.number(), 3) }), {}),
      },
      check: (_manuscript, { options }) => {
        seen.push(options.limit);
      },
    });
    const plugins = { example: { rules: { rule } } };

    proofreadManuscript(
      parsed("本文"),
      defineConfig({ plugins, rules: { "example/rule": "error" } }),
    );
    proofreadManuscript(
      parsed("本文"),
      defineConfig({ plugins, rules: { "example/rule": ["error", { limit: 5 }] } }),
    );

    expect(seen).toEqual([3, 5]);
  });

  test("checks rule names and options with types", () => {
    const rule = defineRule({
      kind: "parsed",
      meta: { description: "", messages: {} },
      check: () => {},
    });

    // @ts-expect-error -- 存在しないルール
    defineConfig({ rules: { "kg/dahs": "error" } });
    // @ts-expect-error -- 存在しないオプションの値
    defineConfig({ rules: { "kg/dash": ["error", { preferred: "ー" }] } });
    // @ts-expect-error -- プラグインに無いルール
    defineConfig({ plugins: { example: { rules: { rule } } }, rules: { "example/other": "off" } });

    expect(
      defineConfig({ plugins: { example: { rules: { rule } } }, rules: { "example/rule": "off" } }),
    ).toBeDefined();
  });

  test("rejects a report that does not match the public report schema", () => {
    const rule = defineRule({
      kind: "parsed",
      meta: { description: "", messages: { broken: "broken" } },
      check: (_manuscript, context) => {
        // JavaScript のルールは何でも報告できる。それを止めるのはレポートのスキーマである。
        context.report({ range: null, messageId: "broken" } as unknown as never);
      },
    });

    const result = proofreadManuscript(parsed("本文"), withRule(rule));

    expect.assert(result.ok === false, "expected proofreadManuscript to report a failure");
    expect(result.error).toMatchObject({
      kind: "InvalidReport",
      ruleId: "example/rule",
    });
  });

  test("names the message ID when a rule reports one it never declared", () => {
    const rule = defineRule({
      kind: "parsed",
      meta: { description: "", messages: {} },
      check: (manuscript, context) => {
        const firstGrapheme = manuscript.graphemes[0];
        expect.assert(firstGrapheme !== undefined, "manuscript has no first grapheme");

        context.report({ range: firstGrapheme.range, messageId: "missing" });
      },
    });

    expect(proofreadManuscript(parsed("本文"), withRule(rule))).toEqual({
      ok: false,
      error: {
        kind: "UnknownMessageId",
        ruleId: "example/rule",
        messageId: "missing",
      },
    });
  });

  test("turns a throwing rule into a typed error instead of propagating the throw", () => {
    const failure = new Error("boom");
    const rule = defineRule({
      kind: "parsed",
      meta: { description: "", messages: {} },
      check: () => {
        throw failure;
      },
    });

    expect(proofreadManuscript(parsed("本文"), withRule(rule))).toEqual({
      ok: false,
      error: { kind: "RuleThrew", ruleId: "example/rule", cause: failure },
    });
  });

  test("runs parsed and composed rules from a composed manuscript", () => {
    const seen: string[] = [];
    const parsedRule = defineRule({
      kind: "parsed",
      meta: { description: "", messages: {} },
      check: () => {
        seen.push("parsed");
      },
    });
    const composedRule = defineRule({
      kind: "composed",
      meta: { description: "", messages: {} },
      check: (manuscript: NovelComposedManuscript) => {
        seen.push(`composed:${manuscript.layout.stats.pages}`);
      },
    });

    const result = proofreadManuscript(
      composed("本文"),
      defineConfig({
        plugins: { example: { rules: { parsedRule, composedRule } } },
        rules: { "example/parsedRule": "error", "example/composedRule": "error" },
      }),
    );

    expect(result.ok).toBe(true);
    expect(seen).toEqual(["parsed", "composed:1"]);
  });
});

test("restores the saved rules, without the entries that cannot be used", () => {
  const rules = restoreRules({
    "kg/dash": ["error", { preferred: "—" }],
    "kg/even-ellipsis": "off",
    "kg/removed-rule": "error",
    "kg/max-arabic-numeral-digits": ["error", { maxDigits: 0 }],
    "kg/variant-character": 1,
  });

  expect(rules).toEqual({ "kg/dash": ["error", { preferred: "—" }], "kg/even-ellipsis": "off" });
  expect([restoreRules(null), restoreRules([]), restoreRules("off")]).toEqual([{}, {}, {}]);
});
