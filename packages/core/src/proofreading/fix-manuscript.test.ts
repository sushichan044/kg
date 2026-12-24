import { describe, expect, test } from "vite-plus/test";

import { kakuyomuParser } from "../parser/kakuyomu-parser";
import type { ManuscriptParser } from "../parser/manuscript-parser";
import { parseManuscript } from "../parser/parse-manuscript";
import { pixivParser } from "../parser/pixiv-parser";
import { applyFixes, fixManuscript } from "./fix-manuscript";
import { proofreadManuscript } from "./proofread-manuscript";
import { recommended } from "./proofreading-config";
import { defineRule } from "./proofreading-rule";

function fix(source: string, parser?: ManuscriptParser) {
  const result = fixManuscript(source, recommended, parser === undefined ? {} : { parser });
  expect.assert(result.ok, "expected fixManuscript to succeed");
  return result.value;
}

function diagnose(source: string, parser?: ManuscriptParser) {
  const parsed = parseManuscript(source, parser === undefined ? {} : { parser });
  expect.assert(parsed.ok, "fixture did not parse");
  const result = proofreadManuscript(parsed.value, recommended);
  expect.assert(result.ok, "expected proofreadManuscript to succeed");
  return result.value;
}

function onlySuggestion(source: string, parser?: ManuscriptParser): string | null {
  const diagnostics = diagnose(source, parser);
  expect(diagnostics).toHaveLength(1);
  const [diagnostic] = diagnostics;
  expect.assert(diagnostic !== undefined);
  expect(diagnostic.fix).toBeUndefined();
  if (diagnostic.suggestion === undefined) return null;
  return applyFixes(source, [{ ...diagnostic, fix: diagnostic.suggestion }]);
}

describe("fixManuscript", () => {
  test.each([
    ["　そう...ですか", "　そう……ですか"],
    ["　そう............ですか", "　そう…………ですか"],
    ["　そう......ですか", "　そう……ですか"],
    ["　そう⋯⋯ですか", "　そう……ですか"],
    ["　そう…ですか", "　そう……ですか"],
    ["　そう・・・ですか", "　そう……ですか"],
    ["　そう—ですか", "　そう――ですか"],
    ["　そう--ですか", "　そう――ですか"],
    ["　そう───ですか", "　そう――――ですか"],
    ["「また雨か。」", "「また雨か」"],
    ["　えっ！そんな", "　えっ！　そんな"],
    ["　えっ！  そんな", "　えっ！　そんな"],
    ["「えっ！　」", "「えっ！」"],
    ["　「本文」", "「本文」"],
    ["　すごい!?たぶん", "　すごい！？　たぶん"],
    ["｢本文､です｡｣", "「本文、です」"],
  ])("turns %s into %s", (source, expected) => {
    const result = fix(source);

    expect(result).toEqual({ source: expected, diagnostics: [] });
  });

  test("keeps line breaks and everything a rule did not report", () => {
    const result = fix("　一行目...\r\n\r\n　Hello, world!\r\n「二行目。」");

    expect(result.source).toBe("　一行目……\r\n\r\n　Hello, world!\r\n「二行目」");
  });

  test("inserts a space outside the notation that ends with the mark", () => {
    const kakuyomu = fix("　《《すごい！》》たぶん", kakuyomuParser);
    const pixiv = fix("　[[rb:本気！ > マジ]]たぶん", pixivParser);

    expect(kakuyomu.source).toBe("　《《すごい！》》　たぶん");
    expect(pixiv.source).toBe("　[[rb:本気！ > マジ]]　たぶん");
  });

  test("does not touch a finding that notation runs through", () => {
    const source = "　そう.《《..》》ですか";

    const result = fix(source, kakuyomuParser);

    expect(result.source).toBe(source);
    expect(result.diagnostics).toHaveLength(1);
  });

  test("does not empty notation", () => {
    const source = "「そう《《。》》」";

    const result = fix(source, kakuyomuParser);

    expect(result.source).toBe(source);
  });

  test("leaves the findings that need the author's judgement", () => {
    const source = "本文\n―――\n　2026年";

    const result = fix(source);

    expect(result.source).toBe(source);
    expect(result.diagnostics.map(({ origin }) => origin.id)).toEqual([
      "kg/paragraph-opening",
      "kg/dash",
      "kg/max-arabic-numeral-digits",
    ]);
  });

  test("stops when rules keep undoing each other", () => {
    const swap = defineRule({
      kind: "parsed",
      meta: { description: "", messages: { swap: "" } },
      check: ({ graphemes, displayText }, { report }) => {
        const range = graphemes[0]?.range;
        if (range === undefined) return;
        report({
          range,
          messageId: "swap",
          fix: (fixer) => fixer.replace(range, displayText === "あ" ? "い" : "あ"),
        });
      },
    });

    const result = fixManuscript("あ", {
      plugins: { example: { rules: { swap } } },
      rules: { "example/swap": "error" },
    });

    expect(result).toMatchObject({ ok: true, value: { source: "あ" } });
  });
});

describe("applyFixes", () => {
  test("applies only the first of two fixes that touch", () => {
    const diagnostics = diagnose("　…...");
    expect(diagnostics).toHaveLength(2);

    expect(applyFixes("　…...", diagnostics)).toBe("　……...");
  });
});

describe("suggestions", () => {
  test.each([
    ["本文", "　本文"],
    [" 本文", "　本文"],
    ["　　本文", "　本文"],
    ["　本文(注", "　本文（注"],
    ["　そう。。それ", "　そう。それ"],
    ["　そう。。。それ", "　そう……それ"],
    ["　１－２", "　１――２"],
    ["　２０２６年", null],
  ])("offers for %s the text %s", (source, expected) => {
    expect(onlySuggestion(source)).toBe(expected);
  });

  test("indents outside the notation that starts the line", () => {
    expect(onlySuggestion("｜本文《ほんぶん》です", kakuyomuParser)).toBe(
      "　｜本文《ほんぶん》です",
    );
    expect(onlySuggestion("[[rb:本文 > ほんぶん]]です", pixivParser)).toBe(
      "　[[rb:本文 > ほんぶん]]です",
    );
  });
});
