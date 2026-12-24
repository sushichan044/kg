import { describe, expect, test } from "vite-plus/test";

import type { ManuscriptDiagnostic } from "../../diagnostic/manuscript-diagnostic";
import { parseManuscript } from "../../parser/parse-manuscript";
import { proofreadManuscript } from "../proofread-manuscript";
import { recommended } from "../proofreading-config";
import type { BuiltInRuleEntries, ProofreadingConfig } from "../proofreading-config";

function diagnoseWith(
  source: string,
  rules: ProofreadingConfig["rules"],
): readonly ManuscriptDiagnostic[] {
  const parsed = parseManuscript(source);
  expect.assert(parsed.ok, "fixture did not parse");

  const result = proofreadManuscript(parsed.value, { rules });
  expect.assert(result.ok, "expected proofreadManuscript to succeed");

  return result.value;
}

function diagnose(source: string, rule: keyof BuiltInRuleEntries): readonly ManuscriptDiagnostic[] {
  return diagnoseWith(source, { [rule]: "error" });
}

function only(diagnostics: readonly ManuscriptDiagnostic[]): ManuscriptDiagnostic {
  expect(diagnostics).toHaveLength(1);
  const first = diagnostics[0];
  expect.assert(first !== undefined, "expected one diagnostic");

  return first;
}

describe("kg/paragraph-opening", () => {
  test("reports prose that is not indented", () => {
    const diagnostics = diagnose("本文", "kg/paragraph-opening");

    expect(only(diagnostics)).toMatchObject({
      message: "段落の先頭には全角スペースまたは開き括弧が必要です",
      range: { display: { start: 0, end: 1 } },
    });
  });

  test("reports a halfwidth space where the indent belongs", () => {
    const diagnostics = diagnose(" 本文", "kg/paragraph-opening");

    expect(only(diagnostics)).toMatchObject({
      message: "段落の先頭には全角スペースまたは開き括弧が必要です",
      range: { display: { start: 0, end: 1 } },
    });
  });

  test("reports a tab where the indent belongs", () => {
    const diagnostics = diagnose("\t本文", "kg/paragraph-opening");

    expect(only(diagnostics)).toMatchObject({
      message: "段落の先頭には全角スペースまたは開き括弧が必要です",
      range: { display: { start: 0, end: 1 } },
    });
  });

  test("accepts exactly one ideographic space", () => {
    const diagnostics = diagnose("　本文", "kg/paragraph-opening");

    expect(diagnostics).toEqual([]);
  });

  test("reports an indent wider than one ideographic space", () => {
    const diagnostics = diagnose("　　本文", "kg/paragraph-opening");

    expect(only(diagnostics)).toMatchObject({
      message: "段落冒頭の字下げは全角スペース1字にしてください",
      range: { display: { start: 0, end: 2 } },
    });
  });

  test("reports an ideographic space followed by a halfwidth space", () => {
    const diagnostics = diagnose("　 本文", "kg/paragraph-opening");

    expect(only(diagnostics)).toMatchObject({
      message: "段落冒頭の字下げは全角スペース1字にしてください",
      range: { display: { start: 0, end: 2 } },
    });
  });

  test("accepts a paragraph that opens with a bracket", () => {
    const diagnostics = diagnose("「本文」", "kg/paragraph-opening");

    expect(diagnostics).toEqual([]);
  });

  test("reports the indent before a paragraph that opens with a bracket", () => {
    const diagnostics = diagnose("　「本文」", "kg/paragraph-opening");

    expect(only(diagnostics)).toMatchObject({
      message: "括弧から始まる段落を字下げすることはできません",
      range: { display: { start: 0, end: 1 } },
    });
  });

  test("reports a halfwidth indent before a bracket once, not as two findings", () => {
    const diagnostics = diagnose(" 「本文」", "kg/paragraph-opening");

    expect(only(diagnostics)).toMatchObject({
      message: "括弧から始まる段落を字下げすることはできません",
      range: { display: { start: 0, end: 1 } },
    });
  });

  test("leaves a line made only of decoration symbols alone", () => {
    const diagnostics = diagnose("　本文\n＊　＊　＊\n　本文", "kg/paragraph-opening");

    expect(diagnostics).toEqual([]);
  });

  test("leaves a line of spaces alone", () => {
    const diagnostics = diagnose("　本文\n　　\n　本文", "kg/paragraph-opening");

    expect(diagnostics).toEqual([]);
  });
});

describe("kg/space-after-question-or-exclamation", () => {
  test.each(["‼", "⁇", "⁈", "⁉"])(
    "applies question-mark spacing rules to the compound mark %s",
    (mark) => {
      const rule = "kg/space-after-question-or-exclamation" as const;

      const missing = diagnose(`　えっ${mark}そんな`, rule);
      const beforeClosing = diagnose(`「えっ${mark}　」`, rule);
      const halfwidth = diagnose(`　えっ${mark} そんな`, rule);

      expect(only(missing)).toMatchObject({
        message: "文末記号の直後には全角スペースか閉じ括弧が必要です",
        range: { display: { start: 3, end: 4 } },
      });
      expect(only(beforeClosing)).toMatchObject({
        message: "閉じ括弧の直前に空白を置くことはできません",
        range: { display: { start: 4, end: 5 } },
      });
      expect(only(halfwidth)).toMatchObject({
        message: "文末記号の直後の空白は全角スペース1字にしてください",
        range: { display: { start: 4, end: 5 } },
      });
      expect(diagnose(`　えっ${mark}　そんな`, rule)).toEqual([]);
      expect(diagnose(`「えっ${mark}」`, rule)).toEqual([]);
      expect(diagnose(`　えっ${mark}\n　本文`, rule)).toEqual([]);
    },
  );

  test("reports a mixed run of fullwidth and compound marks as one range", () => {
    const diagnostics = diagnose("　えっ！⁉？そんな", "kg/space-after-question-or-exclamation");

    expect(only(diagnostics)).toMatchObject({ range: { display: { start: 3, end: 6 } } });
  });

  test("reports the whole run of marks when no gap follows", () => {
    const diagnostics = diagnose("　えっ！？そんな", "kg/space-after-question-or-exclamation");

    expect(only(diagnostics)).toMatchObject({
      message: "文末記号の直後には全角スペースか閉じ括弧が必要です",
      range: { display: { start: 3, end: 5 } },
    });
  });

  test("accepts exactly one ideographic space", () => {
    const diagnostics = diagnose("　えっ！　そんな", "kg/space-after-question-or-exclamation");

    expect(diagnostics).toEqual([]);
  });

  test("reports two ideographic spaces", () => {
    const diagnostics = diagnose("　えっ！　　そんな", "kg/space-after-question-or-exclamation");

    expect(only(diagnostics)).toMatchObject({
      message: "文末記号の直後の空白は全角スペース1字にしてください",
      range: { display: { start: 4, end: 6 } },
    });
  });

  test("reports a halfwidth space", () => {
    const diagnostics = diagnose("　えっ！ そんな", "kg/space-after-question-or-exclamation");

    expect(only(diagnostics).message).toBe("文末記号の直後の空白は全角スペース1字にしてください");
  });

  test("accepts a closing bracket right after the marks", () => {
    const diagnostics = diagnose("「えっ！」", "kg/space-after-question-or-exclamation");

    expect(diagnostics).toEqual([]);
  });

  test("reports a space between the marks and a closing bracket", () => {
    const diagnostics = diagnose("「えっ！　」", "kg/space-after-question-or-exclamation");

    expect(only(diagnostics)).toMatchObject({
      message: "閉じ括弧の直前に空白を置くことはできません",
      range: { display: { start: 4, end: 5 } },
    });
  });

  test("accepts marks at the end of a line", () => {
    const diagnostics = diagnose("　えっ！\n　本文", "kg/space-after-question-or-exclamation");

    expect(diagnostics).toEqual([]);
  });
});

describe("kg/ellipsis-character", () => {
  test("reports halfwidth periods standing in for an ellipsis", () => {
    const diagnostics = diagnose("　そう...ですか", "kg/ellipsis-character");

    expect(only(diagnostics).range.display).toEqual({ start: 3, end: 6 });
  });

  test("reports a midline horizontal ellipsis", () => {
    const diagnostics = diagnose("　そう⋯ですか", "kg/ellipsis-character");

    expect(only(diagnostics).range.display).toEqual({ start: 3, end: 4 });
  });
});

describe("kg/dash", () => {
  test("accepts an even run of the default dash", () => {
    const diagnostics = diagnose("　そう――ですか", "kg/dash");

    expect(diagnostics).toEqual([]);
  });

  test("reports an odd run of the default dash", () => {
    const diagnostics = diagnose("　そう―ですか", "kg/dash");

    expect(only(diagnostics)).toMatchObject({
      id: "rule:kg/dash:even-count:3:4",
      origin: { id: "kg/dash" },
      message: "連続するダッシュの数は偶数にしてください",
      range: { display: { start: 3, end: 4 } },
    });
  });

  test("reports em dashes when the default dash is preferred", () => {
    const diagnostics = diagnose("　そう——ですか", "kg/dash");

    expect(only(diagnostics)).toMatchObject({
      id: "rule:kg/dash:character:3:5",
      origin: { id: "kg/dash" },
      message: "ダッシュには「―」を使ってください",
      range: { display: { start: 3, end: 5 } },
    });
  });

  test("reports repeated hyphens", () => {
    const diagnostics = diagnose("　そう--ですか", "kg/dash");

    expect(only(diagnostics).range.display).toEqual({ start: 3, end: 5 });
  });

  test.each(["–", "─", "━", "﹣", "－"])("reports the non-preferred dash %s", (dash) => {
    const diagnostics = diagnose(`　そう${dash}${dash}ですか`, "kg/dash");

    expect(only(diagnostics)).toMatchObject({
      id: "rule:kg/dash:character:3:5",
      message: "ダッシュには「―」を使ってください",
    });
  });

  test("accepts a single ASCII hyphen", () => {
    const diagnostics = diagnose("　A-B", "kg/dash");

    expect(diagnostics).toEqual([]);
  });

  test("reports a mixed run only as a character error", () => {
    const diagnostics = diagnose("　そう―—―ですか", "kg/dash");

    expect(only(diagnostics)).toMatchObject({
      id: "rule:kg/dash:character:3:6",
      range: { display: { start: 3, end: 6 } },
    });
  });
});

describe("recommended", () => {
  test("allows repeated choonpu", () => {
    const diagnostics = diagnoseWith("　そーーですか", recommended.rules);

    expect(diagnostics).toEqual([]);
  });
});

describe("kg/fullwidth-japanese-punctuation", () => {
  test("reports halfwidth kana punctuation as an error", () => {
    const diagnostics = diagnose("　こんにちは｡", "kg/fullwidth-japanese-punctuation");

    expect(only(diagnostics)).toMatchObject({
      message: "半角の「｡」があります。日本語の句読点・括弧・感嘆符・疑問符は全角にしてください",
    });
  });

  test("reports a halfwidth exclamation mark beside Japanese", () => {
    const diagnostics = diagnose("　すごい!", "kg/fullwidth-japanese-punctuation");

    expect(only(diagnostics)).toMatchObject({
      message: "半角の「!」があります。日本語の句読点・括弧・感嘆符・疑問符は全角にしてください",
    });
  });

  test.each([
    ["before", "　𠮷!"],
    ["after", "　!𠮷"],
  ])("recognises an astral kanji %s a halfwidth mark as Japanese", (_position, source) => {
    const diagnostics = diagnose(source, "kg/fullwidth-japanese-punctuation");

    expect(only(diagnostics)).toMatchObject({
      message: "半角の「!」があります。日本語の句読点・括弧・感嘆符・疑問符は全角にしてください",
    });
  });

  test("leaves halfwidth punctuation in Latin text alone", () => {
    const diagnostics = diagnose("　Hello, world.", "kg/fullwidth-japanese-punctuation");

    expect(diagnostics).toEqual([]);
  });

  test("leaves periods standing in for an ellipsis to the ellipsis rule", () => {
    const diagnostics = diagnose("　そう...ですか", "kg/fullwidth-japanese-punctuation");

    expect(diagnostics).toEqual([]);
  });
});

describe("kg/consistent-numeral-width", () => {
  test("reports once at the first halfwidth numeral when both widths appear", () => {
    const diagnostics = diagnose("　1と１と2", "kg/consistent-numeral-width");

    expect(only(diagnostics)).toMatchObject({
      message: "半角数字「1」と全角数字「１」が混在しています。作品内の方針を確認してください",
      range: { display: { start: 1, end: 2 } },
    });
  });

  test("stays quiet when only one width appears", () => {
    const diagnostics = diagnose("　1と2", "kg/consistent-numeral-width");

    expect(diagnostics).toEqual([]);
  });
});

describe("kg/consistent-latin-width", () => {
  test("reports once when both latin widths appear", () => {
    const diagnostics = diagnose("　AとＡ", "kg/consistent-latin-width");

    expect(only(diagnostics)).toMatchObject({
      message: "半角英字「A」と全角英字「Ａ」が混在しています。作品内の方針を確認してください",
    });
  });
});

describe("kg/consistent-kanji-opening", () => {
  test("reports the kanji form when the kana form is also used", () => {
    const diagnostics = diagnose("　出来る\n　できる", "kg/consistent-kanji-opening");

    expect(only(diagnostics)).toMatchObject({
      message:
        "「出来る」と「できる」が混在しています。文脈上の使い分けか表記ゆれかを確認してください",
      range: { display: { start: 1, end: 4 } },
    });
  });

  test("stays quiet when only the kanji form is used", () => {
    const diagnostics = diagnose("　出来る", "kg/consistent-kanji-opening");

    expect(diagnostics).toEqual([]);
  });
});

describe("kg/no-halfwidth-near-japanese", () => {
  test("reports halfwidth parentheses beside Japanese", () => {
    const diagnostics = diagnose("　本文(注)", "kg/no-halfwidth-near-japanese");

    expect(diagnostics.map(({ message }) => message)).toEqual([
      "日本語の前後に半角の「(」があります。全角にすべきか確認してください",
      "日本語の前後に半角の「)」があります。全角にすべきか確認してください",
    ]);
  });

  test.each(["　Hello, world.", "　3.14と(a, b)", "　そう...ですか"])(
    "leaves %s alone",
    (source) => {
      const diagnostics = diagnose(source, "kg/no-halfwidth-near-japanese");

      expect(diagnostics.filter(({ message }) => message.includes("「.」"))).toEqual([]);
    },
  );
});

describe("headings", () => {
  test.each(["第一章", "第12話　雨の朝", "プロローグ", "第三部「帰郷」"])(
    "does not ask to indent the heading %s",
    (heading) => {
      expect(diagnose(`${heading}\n　本文`, "kg/paragraph-opening")).toEqual([]);
    },
  );

  test("still asks to indent prose that starts with a chapter's name", () => {
    expect(diagnose("第一章はとても長い。", "kg/paragraph-opening")).toHaveLength(1);
  });
});

describe("options", () => {
  test("takes the brackets that open a paragraph", () => {
    const diagnostics = diagnoseWith("　《本文》\n　「本文」", {
      "kg/paragraph-opening": ["error", { openingBrackets: "《" }],
    });

    expect(only(diagnostics)).toMatchObject({
      message: "括弧から始まる段落を字下げすることはできません",
      range: { display: { start: 0, end: 1 } },
    });
  });

  test.each([
    { preferred: "—", alternative: "―" },
    { preferred: "─", alternative: "—" },
  ])("takes $preferred as the preferred dash", ({ preferred, alternative }) => {
    const rules = { "kg/dash": ["error", { preferred }] } as const;

    const accepted = diagnoseWith(`　そう${preferred}${preferred}ですか`, rules);
    const rejected = diagnoseWith(`　そう${alternative}${alternative}ですか`, rules);

    expect(accepted).toEqual([]);
    expect(only(rejected).message).toBe(`ダッシュには「${preferred}」を使ってください`);
  });

  test("takes the number of digits to allow", () => {
    const diagnostics = diagnoseWith("　12345と123", {
      "kg/max-arabic-numeral-digits": ["error", { maxDigits: 4 }],
    });

    expect(only(diagnostics)).toMatchObject({
      message: "4桁を超えるアラビア数字が使われています",
      range: { display: { start: 1, end: 6 } },
    });
  });

  test("takes the pairs of spellings", () => {
    const diagnostics = diagnoseWith("　その事とそのこと", {
      "kg/consistent-kanji-opening": ["error", { pairs: [{ closed: "事", opened: "こと" }] }],
    });

    expect(only(diagnostics).range.display).toEqual({ start: 3, end: 4 });
  });

  test("takes a further sentence-ending mark, with its variation selector", () => {
    const rules = {
      "kg/space-after-question-or-exclamation": ["error", { additionalSentenceEndingMarks: "❤" }],
    } as const;

    expect(diagnoseWith("❤️　次", rules)).toEqual([]);
    expect(diagnoseWith("❤️次", rules)).toHaveLength(1);
  });

  test.each<ProofreadingConfig["rules"]>([
    { "kg/paragraph-opening": ["error", { openingBrackets: "" }] },
    { "kg/dash": ["error", { preferred: "ー" }] },
    { "kg/dash": ["error", { prefered: "―" }] },
    { "kg/max-arabic-numeral-digits": ["error", { maxDigits: 0 }] },
    { "kg/consistent-kanji-opening": ["error", { pairs: [{ closed: "事", opened: "事" }] }] },
    {
      "kg/space-after-question-or-exclamation": ["error", { additionalSentenceEndingMarks: null }],
    },
    { "kg/even-ellipsis": ["error", {}] },
  ])("rejects %o", (rules) => {
    const parsed = parseManuscript("本文");
    expect.assert(parsed.ok);

    const result = proofreadManuscript(parsed.value, { rules });

    expect.assert(!result.ok);
    expect(result.error).toMatchObject({
      kind: "InvalidRuleOptions",
      ruleId: Object.keys(rules)[0],
    });
  });
});
