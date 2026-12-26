import { describe, expect, test } from "vite-plus/test";

import { FontSizeQ } from "../appearance/font-size-q";
import { PaperSize } from "../appearance/paper-size";
import { parseManuscript } from "../parser/parse-manuscript";
import { composeManuscript } from "./compose-manuscript";
import { NovelCompositionSettings, PageFitError } from "./composition-settings";
import { ManuscriptGeometry } from "./manuscript-geometry";
import { novelComposer } from "./novel-composer";

const a5 = NovelCompositionSettings.defaults;

function rejection(settings: NovelCompositionSettings) {
  const parsed = parseManuscript("本文");
  expect.assert(parsed.ok);

  const composed = composeManuscript(parsed.value, { composer: novelComposer, settings });

  expect.assert(!composed.ok);
  return composed.error.kind;
}

describe("physical page dimensions", () => {
  test("fills A5 with the fixed 12.7Q two-stage format and asymmetric margins", () => {
    const geometry = ManuscriptGeometry.of(a5.flow, a5.appearance, a5.page);

    expect(NovelCompositionSettings.is(a5)).toBe(true);
    expect(geometry.cellSizeMm).toBe(3.175);
    expect(geometry.contentWidthMm).toBeCloseTo(113.175, 10);
    expect(geometry.contentHeightMm).toBeCloseTo(181.45, 10);
    expect(geometry.cellSizeMm + geometry.lineGapMm).toBe(5);
    expect(geometry.stageGapMm).toBe(10);
    expect(geometry.contentHeightMm + geometry.topMm + geometry.bottomMm).toBeCloseTo(210, 10);
    expect(geometry.contentWidthMm + geometry.innerMm + geometry.outerMm).toBeCloseTo(148, 10);
  });

  test("selects the fixed A6 format and composes 697 characters per page", () => {
    const settings = NovelCompositionSettings.forPaper("a6", a5);
    const geometry = ManuscriptGeometry.of(settings.flow, settings.appearance, settings.page);
    expect(settings.flow).toEqual({ lineLengthEm: 41, linesPerStage: 17, stagesPerPage: 1 });
    expect(settings.appearance.fontSizeQ).toBe(12);
    expect(NovelCompositionSettings.is(settings)).toBe(true);
    expect(geometry.contentHeightMm).toBe(123);
    expect(geometry.lineGapMm).toBe(1.75);
    expect(geometry.cellSizeMm + geometry.lineGapMm).toBe(4.75);
    expect(geometry.contentWidthMm).toBe(79);
    expect(geometry.innerMm).toBe(16);
    expect(geometry.outerMm).toBe(10);
    const parsed = parseManuscript("あ".repeat(698));
    expect.assert(parsed.ok);
    const composed = composeManuscript(parsed.value, { composer: novelComposer, settings });
    expect.assert(composed.ok);
    expect(composed.value.layout.stats.pages).toBe(2);
  });

  test.each(["topMm", "bottomMm", "innerMm", "outerMm", "lineGapMm", "stageGapMm"] as const)(
    "rejects inconsistent %s even when the text would fit",
    (key) => {
      expect(rejection({ ...a5, page: { ...a5.page, [key]: a5.page[key] - 0.01 } })).toBe(
        "InvalidSettings",
      );
    },
  );

  const margins = { topMm: 10, bottomMm: 10, innerMm: 15, outerMm: 10 };

  test.each(["a5", "a6"] as const)("keeps the %s format for its own margins", (paperSize) => {
    const settings = NovelCompositionSettings.forPaper(paperSize, a5);
    const { lineGapMm, stageGapMm, ...own } = settings.page;

    const placed = NovelCompositionSettings.forMargins(own, settings);
    const filled = NovelCompositionSettings.fillMargins(own, settings);

    expect.assert(placed.ok && filled.ok);
    expect(filled.value).toEqual(placed.value);
    expect(placed.value.flow).toEqual(settings.flow);
    expect(placed.value.page.lineGapMm).toBeCloseTo(lineGapMm, 10);
    expect(placed.value.page.stageGapMm).toBeCloseTo(stageGapMm, 10);
    expect(placed.value.page.bottomMm).toBeCloseTo(own.bottomMm, 10);
  });

  test("keeps the characters and lines, and spreads the gaps to the given margins", () => {
    const placed = NovelCompositionSettings.forMargins(margins, a5);

    expect.assert(placed.ok);
    expect(placed.value.flow).toEqual(a5.flow);
    expect(placed.value.appearance).toEqual(a5.appearance);
    expect(placed.value.page).toMatchObject(margins);
    expect(placed.value.page.lineGapMm).toBeCloseTo((123 - 23 * 3.175) / 22, 10);
    expect(placed.value.page.stageGapMm).toBeCloseTo(190 - 54 * 3.175, 10);
  });

  test("keeps the given gaps and leaves the rest at the bottom and the outer edge", () => {
    const placed = NovelCompositionSettings.forMargins(
      { ...margins, linePitchQ: 21, stageGapMm: 10 },
      a5,
    );

    expect.assert(placed.ok);
    expect(placed.value.page).toMatchObject({
      stageGapMm: 10,
      topMm: 10,
      innerMm: 15,
    });
    expect(placed.value.page.lineGapMm).toBeCloseTo(5.25 - 3.175, 10);
    expect(placed.value.page.bottomMm).toBeCloseTo(18.55, 10);
    expect(placed.value.page.outerMm).toBeCloseTo(14.325, 10);
  });

  test("chooses as many characters and lines as the margins allow when asked", () => {
    const filled = NovelCompositionSettings.fillMargins(margins, a5);

    expect.assert(filled.ok);
    expect(filled.value.flow).toEqual({ lineLengthEm: 28, linesPerStage: 24, stagesPerPage: 2 });
    expect(filled.value.page).toMatchObject(margins);
  });

  test("leaves the rest of a single stage in the bottom margin", () => {
    const settings = NovelCompositionSettings.forPaper("a6", a5);

    const placed = NovelCompositionSettings.forMargins(margins, settings);

    expect.assert(placed.ok);
    expect(placed.value.flow).toEqual(settings.flow);
    expect(placed.value.page).toMatchObject({ topMm: 10, bottomMm: 15, stageGapMm: 0 });
  });

  test.each([
    {
      name: "gaps cannot shrink enough",
      spacing: { ...margins, innerMm: 30, outerMm: 20 },
      // 1 行ごとに二分の行間が要る
      widthMm: 23 * 3.175 + 22 * 1.5875 - 98,
      heightMm: 0,
    },
    {
      name: "given stage gap is too wide",
      spacing: { ...margins, stageGapMm: 20 },
      widthMm: 0,
      heightMm: 54 * 3.175 + 20 - 190,
    },
  ])("tells how much is missing when the $name", ({ spacing, widthMm, heightMm }) => {
    const placed = NovelCompositionSettings.forMargins(spacing, a5);

    expect.assert(!placed.ok && placed.error.kind === "PageOverflow");
    expect(placed.error.widthMm).toBeCloseTo(widthMm, 10);
    expect(placed.error.heightMm).toBeCloseTo(heightMm, 10);
  });

  test("keeps the given line pitch when the font size changes", () => {
    const smaller = { ...a5, appearance: { ...a5.appearance, fontSizeQ: 12 } };

    const placed = NovelCompositionSettings.forMargins({ ...margins, linePitchQ: 21 }, smaller);

    expect.assert(placed.ok);
    expect(placed.value.page.lineGapMm).toBeCloseTo(5.25 - 3, 10);
  });

  test("rejects a line pitch without room for ruby", () => {
    const placed = NovelCompositionSettings.forMargins({ ...margins, linePitchQ: 16 }, a5);

    expect(placed).toEqual({ ok: false, error: { kind: "InvalidSettings" } });
  });

  test("centres a variable format on A4 and accepts roundoff", () => {
    const settings = NovelCompositionSettings.forPaper("a4", a5);
    const geometry = ManuscriptGeometry.of(settings.flow, settings.appearance, settings.page);

    expect(NovelCompositionSettings.is(settings)).toBe(true);
    expect(settings.page.topMm).toBe(settings.page.bottomMm);
    expect(settings.page.innerMm).toBe(settings.page.outerMm);
    expect(geometry.paperWidthMm).toBe(210);
    expect(geometry.paperHeightMm).toBe(297);
    expect(
      NovelCompositionSettings.is({
        ...settings,
        page: { ...settings.page, topMm: settings.page.topMm + 1e-7 },
      }),
    ).toBe(true);
    expect(
      rejection({ ...settings, page: { ...settings.page, topMm: settings.page.topMm + 1e-5 } }),
    ).toBe("InvalidSettings");
  });

  test("returns to the fixed A5 format without losing the typeface or reserved lines", () => {
    const custom = NovelCompositionSettings.forPaper("a4", {
      ...a5,
      flow: { lineLengthEm: 10, linesPerStage: 10, stagesPerPage: 1 },
      appearance: { ...a5.appearance, fontSizeQ: 16, fontPreset: "genei-koburi" },
      offsets: { ...a5.offsets, document: { leading: 1, trailing: 0 } },
    });

    const restored = NovelCompositionSettings.forPaper("a5", custom);

    expect(restored.flow).toEqual(a5.flow);
    expect(restored.page).toEqual(a5.page);
    expect(restored.appearance.fontSizeQ).toBe(12.7);
    expect(restored.appearance.fontPreset).toBe("genei-koburi");
    expect(restored.offsets.document.leading).toBe(1);
    expect(NovelCompositionSettings.is(restored)).toBe(true);
  });

  test("accepts authored millimetre gaps and asymmetric margins on a custom page", () => {
    const settings = NovelCompositionSettings.forPaper("a4", a5);
    const page = {
      ...settings.page,
      lineGapMm: 2,
      stageGapMm: 10,
      topMm: 12,
      bottomMm: 103.55,
      innerMm: 30,
      outerMm: 62.975,
    };
    const geometry = ManuscriptGeometry.of(settings.flow, settings.appearance, page);

    expect(NovelCompositionSettings.is({ ...settings, page })).toBe(true);
    expect(geometry.stageGapMm).toBe(10);
    expect(geometry.lineGapMm).toBe(2);
    expect(geometry.topMm).toBe(12);
  });

  test("rejects gaps too narrow for the existing half-size ruby area", () => {
    const settings = NovelCompositionSettings.forPaper("a4", a5);
    const page = {
      ...settings.page,
      lineGapMm: 1,
      outerMm: settings.page.outerMm + (settings.page.lineGapMm - 1) * 22,
    };

    expect(rejection({ ...settings, page })).toBe("InvalidSettings");
  });

  test("rejects an oversized custom grid rather than clamping or shrinking it", () => {
    expect(rejection(NovelCompositionSettings.forPaper("shinsho", a5))).toBe("InvalidSettings");
  });

  test.each([
    ["a6", "A6（文庫）", 105, 148],
    ["shinsho", "新書", 106, 173],
  ] as const)("keeps the %s paper format", (id, label, widthMm, heightMm) => {
    expect(PaperSize.of(id)).toEqual({ id, label, widthMm, heightMm });
  });
});

test("accepts positive finite Q sizes and rejects invalid sizes", () => {
  expect(FontSizeQ.is(12.7)).toBe(true);
  expect(FontSizeQ.is(13)).toBe(true);
  for (const value of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, "12.7"]) {
    expect(FontSizeQ.is(value)).toBe(false);
  }
});

test("explains why the text does not fit", () => {
  const overflow = PageFitError.describe({ kind: "PageOverflow", widthMm: 2.91, heightMm: 0 });
  const invalid = PageFitError.describe({ kind: "InvalidSettings" });

  expect(overflow).toBe("本文が余白の内側に収まりません。横に3mm足りません。");
  expect(invalid).toContain("字数は10〜60、行数は10〜60、段数は1〜3");
});
