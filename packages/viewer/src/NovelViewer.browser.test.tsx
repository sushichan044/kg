import {
  NovelCompositionSettings,
  FontPreset,
  ManuscriptDiagnostic,
  composeManuscript,
  kakuyomuParser,
  novelComposer,
  parseManuscript,
  pixivParser,
} from "@sushichan044/kg-core";
import type {
  ManuscriptAppearanceSettings,
  ManuscriptOffsets,
  NovelComposedManuscript,
  NovelFlowSettings,
} from "@sushichan044/kg-core";
import { proofreadManuscript, recommended } from "@sushichan044/kg-core/lint";
import type { ManuscriptParser } from "@sushichan044/kg-core/plugin";
import {
  createNovelComposer,
  logicalRunMeasurer,
  MeasurementTextRange,
  NamespacedId,
} from "@sushichan044/kg-core/plugin";
import { createRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, test as base } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { fitZoom } from "./fit-zoom";
import { NovelViewer } from "./NovelViewer";
import type { NovelViewerProps, NovelViewHandle } from "./NovelViewer";
import { pageSideAt } from "./page-style";
import { locateSource } from "./source-point";
import type { ReadyTypography } from "./typography";

import "./styles.css";

const flow: NovelFlowSettings = {
  lineLengthEm: 10,
  linesPerStage: 10,
  stagesPerPage: 1,
};

type ViewerFixtureOptions = Readonly<{
  text?: string;
  flow?: NovelFlowSettings;
  offsets?: ManuscriptOffsets;
  appearance?: ManuscriptAppearanceSettings;
  parser?: ManuscriptParser;
  composer?: typeof novelComposer;
  reportedAs?: (found: readonly ManuscriptDiagnostic[]) => readonly ManuscriptDiagnostic[];
}>;

type ViewerFixtureProps = Omit<NovelViewerProps, "composed" | "diagnostics">;

async function renderViewer(options: ViewerFixtureOptions, props: ViewerFixtureProps = {}) {
  const parsed = parseManuscript(options.text ?? "", { parser: options.parser });
  expect.assert(parsed.ok, "fixture did not parse");

  const composed = composeManuscript(parsed.value, {
    composer: options.composer ?? novelComposer,
    settings: NovelCompositionSettings.forPaper(options.flow === undefined ? "a5" : "a4", {
      page: NovelCompositionSettings.defaults.page,
      flow: options.flow ?? NovelCompositionSettings.defaults.flow,
      offsets: options.offsets ?? NovelCompositionSettings.defaults.offsets,
      appearance: options.appearance ?? NovelCompositionSettings.defaults.appearance,
    }),
  });
  expect.assert(composed.ok, "fixture did not compose");

  const proofread = proofreadManuscript(composed.value, recommended);
  expect.assert(proofread.ok, "fixture did not proofread");

  const found = [...parsed.warnings, ...proofread.value];
  const diagnostics = options.reportedAs?.(found) ?? found;
  const typography: ReadyTypography = {
    fontFaces: [],
    fontPreset: composed.value.settings.appearance.fontPreset,
    prepare: (parsed) => ({ parsed, mapRange: (range) => range }),
    fontFamily: FontPreset.of(composed.value.settings.appearance.fontPreset).family,
    composer: options.composer ?? novelComposer,
    measurer: logicalRunMeasurer,
    dispose: () => {},
  };
  const screen = await render(
    <NovelViewer
      composed={composed.value}
      diagnostics={diagnostics}
      typography={typography}
      {...props}
    />,
  );
  await expect
    .poll(() => screen.container.querySelector(".kgv-viewer") !== null, { timeout: 10000 })
    .toBe(true);

  return { composed: composed.value, diagnostics, screen, typography };
}

// ルビ、圏点、ノンブル、読み上げ用の本文は、選択範囲に入らないよう生成コンテンツで描く
function drawnText(element: Element): string {
  const content = getComputedStyle(element, "::before").content;
  if (content === "none" || content === "normal") return "";
  return JSON.parse(content.replaceAll("\\a ", "\\n")) as string;
}

function rubyText(element: Element): string {
  return Array.from(element.querySelectorAll(".kgv-ruby-character"), drawnText).join("");
}

const test = base.extend<{ renderViewer: typeof renderViewer }>({
  renderViewer: async ({}, use) => {
    await use(renderViewer);
  },
});

test("renders sentence initials and punctuation sideways with half-width advances", async ({
  renderViewer,
}) => {
  const { screen } = await renderViewer({ text: "「I love you!」", flow });
  const cells = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-cell"));
  const latinCells = cells.filter(({ textContent }) => /^[!-~]+$/u.test(textContent));

  expect(latinCells.map(({ textContent }) => textContent).join("")).toBe("Iloveyou!");
  for (const cell of latinCells) {
    const glyph = cell.querySelector<HTMLElement>(".kgv-glyph");
    expect.assert(glyph !== null, "cell has no glyph");
    expect(getComputedStyle(glyph).textOrientation).toBe("sideways");
    expect(getComputedStyle(glyph).textCombineUpright).toBe("none");
    expect(cell.getBoundingClientRect().height).toBeCloseTo(
      Number.parseFloat(getComputedStyle(glyph).fontSize) / 2,
      1,
    );
  }
});

test("gives upright Latin initials a full-width vertical advance", async ({ renderViewer }) => {
  const { screen } = await renderViewer({ text: "あBGMい", flow });
  const cells = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-cell"));
  expect(cells.map(({ textContent }) => textContent)).toEqual(["あ", "B", "G", "M", "い"]);

  const [japanese, ...rest] = cells;
  expect.assert(japanese !== undefined, "viewer has no Japanese cell");
  const japaneseBounds = japanese.getBoundingClientRect();
  for (const cell of rest) {
    const cellBounds = cell.getBoundingClientRect();
    const glyph = cell.querySelector<HTMLElement>(".kgv-glyph");
    expect.assert(glyph !== null, "cell has no glyph");
    const glyphBounds = glyph.getBoundingClientRect();

    expect(cellBounds.height).toBeCloseTo(japaneseBounds.height, 1);
    expect(Number.parseFloat(getComputedStyle(glyph).fontSize)).toBeCloseTo(cellBounds.height, 1);
    // フォントのアセントとディセントの合計は、そのフォント自身の全角の枠を数 px 超えることがあり、
    // 超える量はプラットフォームが代替する実際のフォントによって変わる。
    // そのため、グリフのボックスはこまにぴったり収まらず、少しはみ出してもよいことにする。
    expect(glyphBounds.top).toBeGreaterThanOrEqual(cellBounds.top - 3);
    expect(glyphBounds.bottom).toBeLessThanOrEqual(cellBounds.bottom + 3);
  }
});

for (const fontPreset of ["mincho", "genei-koburi"] as const) {
  test(`keeps compound punctuation clear of closing brackets in ${fontPreset}`, async ({
    renderViewer,
  }) => {
    const marks = ["‼", "⁇", "⁈", "⁉"];
    const { screen } = await renderViewer({
      text: marks.map((mark) => `「おお${mark}」`).join("\n"),
      flow,
      appearance: { ...NovelCompositionSettings.defaults.appearance, fontPreset },
    });
    const cells = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-cell"));
    expect(cells.map(({ textContent }) => textContent)).toEqual(
      marks.flatMap((mark) => ["「", "お", "お", mark, "」"]),
    );

    for (const [index, mark] of marks.entries()) {
      const japanese = cells[index * 5 + 2];
      const punctuation = cells[index * 5 + 3];
      const closing = cells[index * 5 + 4];
      expect.assert(japanese !== undefined && punctuation !== undefined && closing !== undefined);
      const glyph = punctuation.querySelector<HTMLElement>(".kgv-glyph");
      expect.assert(glyph !== null, `viewer has no glyph for ${mark}`);

      const punctuationBounds = punctuation.getBoundingClientRect();
      const closingBounds = closing.getBoundingClientRect();
      expect(punctuationBounds.height).toBeCloseTo(japanese.getBoundingClientRect().height, 1);
      expect(closingBounds.top).toBeCloseTo(punctuationBounds.bottom, 1);
      // こまが正しい幅を確保していても、フォントメトリクスは全角の枠を超えることがある。
      expect(glyph.getBoundingClientRect().bottom).toBeLessThanOrEqual(closingBounds.top + 3);
    }
  });
}

test("keeps ruby and emphasis at half the base glyph size", async ({ renderViewer }) => {
  const { screen } = await renderViewer({
    text: "[[rb:夢>ゆめ]][[emphasismark:点>・]]",
    flow,
    parser: pixivParser,
  });
  const glyph = screen.container.querySelector<HTMLElement>(".kgv-glyph");
  const ruby = screen.container.querySelector<HTMLElement>(".kgv-ruby");
  const emphasis = screen.container.querySelector<HTMLElement>(".kgv-emphasis");
  expect.assert(glyph !== null && ruby !== null && emphasis !== null);

  const glyphSize = Number.parseFloat(getComputedStyle(glyph).fontSize);
  expect(Number.parseFloat(getComputedStyle(ruby).fontSize)).toBeCloseTo(glyphSize / 2, 1);
  expect(Number.parseFloat(getComputedStyle(emphasis).fontSize)).toBeCloseTo(glyphSize / 2, 1);
});

test("composes a two-digit number as one tate-chu-yoko cell", async ({ renderViewer }) => {
  const { screen } = await renderViewer({ text: "あ12い", flow });
  const cells = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-cell"));

  expect(cells.map(({ textContent }) => textContent)).toEqual(["あ", "12", "い"]);
  const [japanese, digits] = cells.map((cell) => cell.getBoundingClientRect());
  expect.assert(japanese !== undefined && digits !== undefined);
  expect(digits.height).toBeCloseTo(japanese.height, 1);
});

test("keeps a diagnostic on one digit selectable through its exact source placement", async ({
  renderViewer,
}) => {
  const parsed = parseManuscript("12");
  expect.assert(parsed.ok);
  const digit = parsed.value.graphemes[1];
  expect.assert(digit !== undefined);
  const diagnostic = ManuscriptDiagnostic.of({
    source: "12",
    range: digit.range,
    code: "digit",
    message: "second digit",
    origin: { kind: "rule", id: NamespacedId.of("example/digit") },
    severity: "warning",
  });
  let selected: ManuscriptDiagnostic | undefined;

  const { screen } = await renderViewer(
    { text: "12", reportedAs: () => [diagnostic] },
    {
      onDiagnosticSelect: (found) => {
        selected = found;
      },
    },
  );

  const cells = screen.container.querySelectorAll(".kgv-cell");
  const band = screen.container.querySelector<HTMLElement>(".kgv-diagnostic-band");
  expect.assert(band !== null);
  expect(cells).toHaveLength(1);
  const [cell] = cells;
  expect.assert(cell !== undefined);
  const cellBounds = cell.getBoundingClientRect();
  const bandBounds = band.getBoundingClientRect();
  expect(bandBounds.top).toBeCloseTo(cellBounds.top + cellBounds.height / 2, 1);
  expect(bandBounds.bottom).toBeCloseTo(cellBounds.bottom, 1);
  await screen.getByRole("button", { name: "1行2列: second digit" }).click();
  expect(selected).toEqual(diagnostic);
  const assistiveText = screen.container.querySelector(".kgv-visually-hidden");
  expect.assert(assistiveText !== null);
  expect(drawnText(assistiveText).trim()).toBe("12");
});

test("highlights a shared ligature for a diagnostic on one source member", async ({
  renderViewer,
}) => {
  const parsed = parseManuscript("ffi");
  expect.assert(parsed.ok);
  const member = parsed.value.graphemes[1];
  expect.assert(member !== undefined);
  const diagnostic = ManuscriptDiagnostic.of({
    source: "ffi",
    range: member.range,
    code: "ligature",
    message: "middle letter",
    origin: { kind: "rule", id: NamespacedId.of("example/ligature") },
    severity: "warning",
  });
  const composer = createNovelComposer({
    measurer: (request) =>
      request.kind === "base" && request.text === "ffi"
        ? {
            kind: "clustered",
            advanceEm: 1.25,
            clusters: [
              {
                textRange: MeasurementTextRange.of({ start: 0, end: 3 }),
                layoutSpan: { offsetEm: 0, advanceEm: 1.25 },
                renderSpan: { offsetEm: 0, advanceEm: 1.25 },
              },
            ],
          }
        : logicalRunMeasurer(request),
  });
  let selected: ManuscriptDiagnostic | undefined;

  const { screen } = await renderViewer(
    { text: "ffi", composer, reportedAs: () => [diagnostic] },
    {
      onDiagnosticSelect: (found) => {
        selected = found;
      },
    },
  );

  const cells = screen.container.querySelectorAll(".kgv-cell");
  const band = screen.container.querySelector<HTMLElement>(".kgv-diagnostic-band");
  expect.assert(band !== null);
  expect(cells).toHaveLength(1);
  const cell = cells[0];
  expect.assert(cell !== undefined);
  expect(cell.textContent).toBe("ffi");
  expect(band.getBoundingClientRect().top).toBeCloseTo(cell.getBoundingClientRect().top, 1);
  expect(band.getBoundingClientRect().bottom).toBeCloseTo(cell.getBoundingClientRect().bottom, 1);
  await screen.getByRole("button", { name: "1行2列: middle letter" }).click();
  expect.assert(selected !== undefined);
  expect(selected.range).toEqual(member.range);
});

test("draws contextual ruby overhang without widening its base cell", async ({ renderViewer }) => {
  const { screen } = await renderViewer({
    text: "あ｜漢《かんじよ》あ",
    parser: kakuyomuParser,
    flow,
  });
  const cells = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-cell"));
  const readings = Array.from(
    screen.container.querySelectorAll<HTMLElement>(".kgv-ruby-character"),
  );
  const neighbor = cells[0];
  const baseCell = cells[1];
  const first = readings[0];
  const last = readings.at(-1);
  expect.assert(
    neighbor !== undefined && baseCell !== undefined && first !== undefined && last !== undefined,
  );

  const baseBounds = baseCell.getBoundingClientRect();
  const cellSize = neighbor.getBoundingClientRect().height;
  expect(baseBounds.height).toBeCloseTo(cellSize, 1);
  expect(first.getBoundingClientRect().top).toBeCloseTo(baseBounds.top - cellSize / 2, 1);
  expect(last.getBoundingClientRect().bottom).toBeCloseTo(baseBounds.bottom + cellSize / 2, 1);
  expect(first.getBoundingClientRect().left).toBeCloseTo(baseBounds.right, 1);
});

test("centers a half-em emphasis box on a combined unit", async ({ renderViewer }) => {
  const { screen } = await renderViewer({
    text: "[[emphasismark:12>・]]",
    parser: pixivParser,
    flow,
  });
  const cell = screen.container.querySelector<HTMLElement>(".kgv-cell");
  const mark = screen.container.querySelector<HTMLElement>(".kgv-emphasis-mark");
  expect.assert(cell !== null && mark !== null);

  const body = cell.getBoundingClientRect();
  const bounds = mark.getBoundingClientRect();
  expect(bounds.height).toBeCloseTo(body.height / 2, 1);
  expect(bounds.top + bounds.height / 2).toBeCloseTo(body.top + body.height / 2, 1);
  expect(bounds.left).toBeCloseTo(body.right, 1);
});

for (const [label, precedingLines] of [
  ["first line", 0],
  ["last line", 9],
  ["next stage", 10],
  ["next page", 20],
] as const) {
  test(`preserves ruby geometry at the ${label}`, async ({ renderViewer }) => {
    const { screen } = await renderViewer({
      text: [...Array.from({ length: precedingLines }, () => "あ"), "[[rb:漢>かん]]"].join("\n"),
      parser: pixivParser,
      flow: { ...flow, stagesPerPage: 2 },
    });
    const cells = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-cell"));
    const readings = Array.from(
      screen.container.querySelectorAll<HTMLElement>(".kgv-ruby-character"),
    );
    const cell = cells.at(-1);
    const first = readings[0];
    const last = readings.at(-1);
    expect.assert(cell !== undefined && first !== undefined && last !== undefined);

    const body = cell.getBoundingClientRect();
    expect(first.getBoundingClientRect().top).toBeCloseTo(body.top, 1);
    expect(last.getBoundingClientRect().bottom).toBeCloseTo(body.bottom, 1);
    expect(first.getBoundingClientRect().left).toBeCloseTo(body.right, 1);
  });
}

test("hangs a full stop below the end of its line", async ({ renderViewer }) => {
  const { screen } = await renderViewer({ text: `${"あ".repeat(10)}。続き`, flow });

  const cells = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-cell"));
  const last = cells[9];
  const hanging = cells[10];
  expect.assert(last !== undefined && hanging !== undefined);
  const line = hanging.closest<HTMLElement>(".kgv-line");
  expect.assert(line !== null);
  const lastBounds = last.getBoundingClientRect();
  const hangingBounds = hanging.getBoundingClientRect();

  expect(hanging.textContent).toBe("。");
  expect(hangingBounds.top).toBeCloseTo(line.getBoundingClientRect().bottom, 1);
  expect(hangingBounds.height).toBeCloseTo(lastBounds.height, 1);
  expect(hangingBounds.left).toBeCloseTo(lastBounds.left, 1);
});

test("shows a nominal grid without letting it change text coordinates", async () => {
  const parsed = parseManuscript("あいう");
  expect.assert(parsed.ok, "fixture did not parse");
  const composed = composeManuscript(parsed.value, {
    composer: novelComposer,
    settings: NovelCompositionSettings.forPaper("a4", {
      ...NovelCompositionSettings.defaults,
      flow,
    }),
  });
  expect.assert(composed.ok, "fixture did not compose");
  const composedManuscript = composed.value;

  function ToggleFixture() {
    const [showGrid, setShowGrid] = useState(true);
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setShowGrid((visible) => !visible);
          }}
        >
          マス目
        </button>
        <NovelViewer composed={composedManuscript} showGrid={showGrid} />
      </>
    );
  }

  const screen = await render(<ToggleFixture />);
  await expect
    .poll(() => screen.container.querySelector(".kgv-viewer") !== null, { timeout: 10000 })
    .toBe(true);
  const glyph = screen.container.querySelector<HTMLElement>(".kgv-glyph");
  expect.assert(glyph !== null, "viewer has no glyph");
  const before = glyph.getBoundingClientRect();
  expect(screen.container.querySelectorAll(".kgv-rule-cell")).toHaveLength(100);

  await screen.getByRole("button", { name: "マス目" }).click();
  await expect.poll(() => screen.container.querySelectorAll(".kgv-rule-cell").length).toBe(0);
  const after = glyph.getBoundingClientRect();

  expect(after.top).toBeCloseTo(before.top, 1);
  expect(after.left).toBeCloseTo(before.left, 1);
  expect(after.width).toBeCloseTo(before.width, 1);
  expect(after.height).toBeCloseTo(before.height, 1);
});

test("renders the ruby kind and reading decided by core", async ({ renderViewer }) => {
  const { screen } = await renderViewer({
    text: "[[rb:仮名 > かな]]",
    flow,
    parser: pixivParser,
  });

  const ruby = screen.container.querySelector<HTMLElement>('[data-annotation="ruby"]');
  expect.assert(ruby !== null, "ruby did not render");
  expect(ruby.dataset.rubyFit).toBe("group");
  const reading = ruby.querySelector(".kgv-ruby");
  expect.assert(reading !== null, "ruby reading did not render");
  expect(rubyText(reading)).toBe("かな");
  expect(ruby.querySelectorAll(".kgv-ruby-character")).toHaveLength(2);
});

test("runs a reading down its own line rather than across the page", async ({ renderViewer }) => {
  const { screen } = await renderViewer({
    text: "｜夢《にやりたいこと》",
    flow,
    parser: kakuyomuParser,
  });
  const readingCharacters = Array.from(
    screen.container.querySelectorAll<HTMLElement>(".kgv-ruby-character"),
  ).map((character) => character.getBoundingClientRect());
  const line = screen.container.querySelector<HTMLElement>(".kgv-line");
  expect.assert(line !== null, "viewer has no line");
  expect(readingCharacters).toHaveLength(7);

  const lineBounds = line.getBoundingClientRect();
  const steps = readingCharacters.slice(0, -1).map((previous, index) => ({
    down: (readingCharacters[index + 1]?.top ?? Number.NaN) - previous.bottom,
    across: (readingCharacters[index + 1]?.left ?? Number.NaN) - previous.left,
  }));

  for (const step of steps) {
    expect(step.down).toBeCloseTo(0, 1);
    expect(step.across).toBeCloseTo(0, 1);
  }
  for (const character of readingCharacters) {
    expect(character.top).toBeGreaterThanOrEqual(lineBounds.top - 0.5);
    expect(character.bottom).toBeLessThanOrEqual(lineBounds.bottom + 0.5);
  }
});

test("keeps a base cell centred on a reading longer than it", async ({ renderViewer }) => {
  const { screen } = await renderViewer({
    text: "｜夢《にやりたいこと》",
    flow,
    parser: kakuyomuParser,
  });
  const cell = screen.container.querySelector<HTMLElement>(".kgv-cell");
  const readingCharacters = Array.from(
    screen.container.querySelectorAll<HTMLElement>(".kgv-ruby-character"),
  );
  const first = readingCharacters[0];
  const last = readingCharacters.at(-1);
  expect.assert(cell !== null, "viewer has no base cell");
  expect.assert(first !== undefined && last !== undefined, "viewer has no reading");

  const base = cell.getBoundingClientRect();
  const readingStart = first.getBoundingClientRect().top;
  const readingEnd = last.getBoundingClientRect().bottom;

  expect(readingEnd - readingStart).toBeGreaterThan(base.height);
  expect(base.top + base.height / 2).toBeCloseTo((readingStart + readingEnd) / 2, 1);
});

test("renders semantic styles from composed annotation fragments", async ({ renderViewer }) => {
  const { screen } = await renderViewer({
    text: '[b:太字][i:斜体][[emphasismark:強調>"]] ',
    flow,
    parser: pixivParser,
  });

  const bold = screen.container.querySelector<HTMLElement>('[data-annotation="bold"]');
  const italic = screen.container.querySelector<HTMLElement>('[data-annotation="italic"]');
  const emphasis = screen.container.querySelector<HTMLElement>('[data-annotation="emphasis"]');
  expect.assert(bold !== null && italic !== null && emphasis !== null);
  expect(getComputedStyle(bold).fontWeight).toBe("700");
  expect(getComputedStyle(italic).fontStyle).toBe("italic");
  expect(Array.from(screen.container.querySelectorAll(".kgv-emphasis-mark"), drawnText)).toEqual([
    '"',
    '"',
  ]);
});

test("marks every emphasised character beside its line", async ({ renderViewer }) => {
  const { screen } = await renderViewer({
    text: "無[[emphasismark:圏点>・]]",
    flow,
    parser: pixivParser,
  });
  const line = screen.container.querySelector<HTMLElement>(".kgv-line");
  const cells = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-cell"));
  const marks = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-emphasis-mark"));
  expect.assert(line !== null, "viewer has no line");
  expect(cells.map(({ textContent }) => textContent)).toEqual(["無", "圏", "点"]);
  expect(marks.map(drawnText)).toEqual(["・", "・"]);

  const lineBounds = line.getBoundingClientRect();

  // 圏点を付けた文字 1 字につき圏点が 1 つあり、それぞれが対応するこまの脇の隙間に収まる。
  for (const [index, mark] of marks.entries()) {
    const marked = cells[index + 1];
    expect.assert(marked !== undefined, "viewer has no cell for this mark");
    const markBounds = mark.getBoundingClientRect();
    const cellBounds = marked.getBoundingClientRect();

    expect(markBounds.left).toBeGreaterThanOrEqual(lineBounds.right - 0.5);
    expect(markBounds.top + markBounds.height / 2).toBeCloseTo(
      cellBounds.top + cellBounds.height / 2,
      1,
    );
  }
});

test("places an emphasised character where an unmarked one sits", async ({ renderViewer }) => {
  const { screen } = await renderViewer({
    text: "無[[emphasismark:点>・]]",
    flow,
    parser: pixivParser,
  });
  const cells = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-cell"));
  expect(cells.map(({ textContent }) => textContent)).toEqual(["無", "点"]);
  const [plain, marked] = cells;
  expect.assert(plain !== undefined && marked !== undefined);

  // text-emphasis が圏点のために確保する空きはグリフのボックスに含まれる。
  // そのため、ボックスが動いていても、測定値は動いていないときと同じになる。
  // 代わりに、読み手に見える字面を測る。
  const inkOf = (cell: HTMLElement) => {
    const glyph = cell.querySelector<HTMLElement>(".kgv-glyph");
    expect.assert(glyph !== null, "cell has no glyph");
    const ink = document.createRange();
    ink.selectNodeContents(glyph);
    const bounds = ink.getBoundingClientRect();

    return { left: bounds.left, offsetInCell: bounds.top - cell.getBoundingClientRect().top };
  };

  expect(inkOf(marked).left).toBeCloseTo(inkOf(plain).left, 1);
  expect(inkOf(marked).offsetInCell).toBeCloseTo(inkOf(plain).offsetInCell, 1);
});

test("keeps partially overlapping diagnostics selectable in separate lanes", async ({
  renderViewer,
}) => {
  const selected: string[] = [];
  const { diagnostics, screen } = await renderViewer(
    { text: "「あ、。。」", flow },
    {
      onDiagnosticSelect: (diagnostic) => {
        selected.push(diagnostic.id);
      },
    },
  );
  const consecutive = diagnostics.find(
    ({ origin }) => origin.id === "kg/no-consecutive-punctuation",
  );
  const beforeClosingQuote = diagnostics.find(
    ({ origin }) => origin.id === "kg/punctuation-before-closing-quote",
  );
  expect.assert(
    consecutive !== undefined && beforeClosingQuote !== undefined,
    "fixture produced no partially overlapping diagnostics",
  );

  const consecutiveButton = screen.getByRole("button", {
    name: `${consecutive.location.start.line}行${consecutive.location.start.column}列: ${consecutive.message}`,
  });
  const beforeClosingQuoteButton = screen.getByRole("button", {
    name: `${beforeClosingQuote.location.start.line}行${beforeClosingQuote.location.start.column}列: ${beforeClosingQuote.message}`,
  });

  await consecutiveButton.click();
  await beforeClosingQuoteButton.click();

  expect(selected).toEqual([consecutive.id, beforeClosingQuote.id]);
});

test("keeps a split diagnostic as one control with continuation bands", async ({
  renderViewer,
}) => {
  // 全角の数字の途中では改行しないが、1 行（10 字）に収まらない長さなら分ける。
  // そのため、12 字の数字と、その上の診断は次の行へ続く。
  const { diagnostics, screen } = await renderViewer({
    text: "２０２６".repeat(3),
    flow,
  });
  const diagnostic = diagnostics.find(({ origin }) => origin.id === "kg/max-arabic-numeral-digits");
  expect.assert(diagnostic !== undefined, "fixture produced no numeral diagnostic");
  const bands = screen.container.querySelectorAll(
    `.kgv-diagnostic-band[data-diagnostic-id="${diagnostic.id}"]`,
  );

  expect(bands).toHaveLength(2);
  expect(screen.container.querySelectorAll(".kgv-diagnostic-trigger")).toHaveLength(
    diagnostics.length,
  );
  expect(
    Array.from(bands).filter((band) => band.hasAttribute("data-diagnostic-continued")),
  ).toHaveLength(1);
});

test("bands a diagnostic that falls on a space the composer sets as an アキ", async ({
  renderViewer,
}) => {
  // `！` の後ろの半角スペースは誤ったスペースであり、診断はそのスペース自体を覆う。
  // JLReq は欧文間隔をアキとして組むので、コンポーザーからはグリフではなくグルーとして出てくる。
  // 帯がそこまで届かなければ、読み手には何も伝わらない。
  const { diagnostics, screen } = await renderViewer({ text: "あ！ い", flow });
  const diagnostic = diagnostics.find(
    ({ origin }) => origin.id === "kg/space-after-question-or-exclamation",
  );
  expect.assert(diagnostic !== undefined, "fixture produced no spacing diagnostic");

  expect(
    screen.container.querySelectorAll(
      `.kgv-diagnostic-band[data-diagnostic-id="${diagnostic.id}"]`,
    ),
  ).toHaveLength(1);
});

test("renders reserved lines without introducing phantom graphemes", async ({ renderViewer }) => {
  const offsets: ManuscriptOffsets = {
    document: { leading: 1, trailing: 0 },
    page: { leading: 0, trailing: 0 },
    stage: { leading: 0, trailing: 0 },
  };
  const { screen } = await renderViewer({ text: "あいう", flow, offsets });
  const lines = screen.container.querySelectorAll<HTMLElement>(".kgv-line");

  const reservedLine = lines[0];
  const contentLine = lines[1];
  expect.assert(reservedLine !== undefined, "viewer has no reserved line");
  expect.assert(contentLine !== undefined, "viewer has no content line");
  expect(reservedLine.querySelectorAll(".kgv-cell")).toHaveLength(0);
  expect(
    Array.from(contentLine.querySelectorAll(".kgv-cell"), ({ textContent }) => textContent),
  ).toEqual(["あ", "い", "う"]);
});

for (const zoom of [50, 100, 150]) {
  test(`renders fixed A5 dimensions and mirrored margins at ${zoom}%`, async ({ renderViewer }) => {
    const { screen } = await renderViewer(
      { text: "あ".repeat(27 * 23 * 2 + 1) },
      {
        startPageSide: "left",
        zoom: { value: zoom, min: 1, max: 200, step: 1, onChange: () => {} },
      },
    );
    const pages = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-page"));
    const first = pages[0];
    const second = pages[1];
    expect.assert(first !== undefined && second !== undefined);
    const grid = first.querySelector<HTMLElement>(".kgv-page-grid");
    const stages = first.querySelectorAll<HTMLElement>(".kgv-stage");
    const top = stages[0];
    const bottom = stages[1];
    expect.assert(grid !== null && top !== undefined && bottom !== undefined);
    const lines = top.querySelectorAll<HTMLElement>(".kgv-line");
    const right = lines[0];
    const next = lines[1];
    expect.assert(right !== undefined && next !== undefined);

    const mm = (value: number) => value * (96 / 25.4) * (zoom / 100);
    const bounds = first.getBoundingClientRect();
    const textBounds = grid.getBoundingClientRect();
    const rightBounds = right.getBoundingClientRect();

    expect(pages).toHaveLength(2);
    expect(lines).toHaveLength(23);
    expect(bounds.width).toBeCloseTo(mm(148), 1);
    expect(bounds.height).toBeCloseTo(mm(210), 1);
    expect(textBounds.width).toBeCloseTo(mm(113.175), 0);
    expect(textBounds.height).toBeCloseTo(mm(181.45), 1);
    expect(textBounds.top - bounds.top).toBeCloseTo(mm(16.55), 1);
    expect(bounds.bottom - textBounds.bottom).toBeCloseTo(mm(12), 1);
    const folio = first.querySelector<HTMLElement>(".kgv-folio");
    expect.assert(folio !== null);
    expect(drawnText(folio)).toBe("1");
    expect(folio.getBoundingClientRect().left - bounds.left).toBeCloseTo(mm(13), 1);
    const secondFolio = second.querySelector<HTMLElement>(".kgv-folio");
    expect.assert(secondFolio !== null);
    expect(drawnText(secondFolio)).toBe("2");
    expect(
      second.getBoundingClientRect().right - secondFolio.getBoundingClientRect().right,
    ).toBeCloseTo(mm(13), 1);
    // 本文との間は全角 1 字分
    expect(textBounds.top - folio.getBoundingClientRect().bottom).toBeCloseTo(mm(3.175), 0);
    expect(textBounds.left - bounds.left).toBeCloseTo(mm(13), 1);
    expect(bounds.right - textBounds.right).toBeCloseTo(mm(21.825), 0);
    expect(bottom.getBoundingClientRect().top - top.getBoundingClientRect().bottom).toBeCloseTo(
      mm(10),
      1,
    );
    expect(rightBounds.width).toBeCloseTo(mm(3.175), 1);
    expect(rightBounds.height).toBeCloseTo(mm(27 * 3.175), 1);
    expect(rightBounds.left - next.getBoundingClientRect().left).toBeCloseTo(mm(5), 1);
    expect(Number.parseFloat(getComputedStyle(second).paddingLeft)).toBeCloseTo(mm(21.825), 1);
    expect(Number.parseFloat(getComputedStyle(second).paddingRight)).toBeCloseTo(mm(13), 1);
  });
}

for (const startPageSide of ["right", "left"] as const) {
  test(`arranges spreads from the ${startPageSide} side and restores single pages`, async ({
    renderViewer,
  }) => {
    const { screen, composed, typography } = await renderViewer(
      { text: "あ".repeat(27 * 23 * 2 * 3 + 1) },
      { spread: true, startPageSide },
    );
    const pages = Array.from(screen.container.querySelectorAll<HTMLElement>(".kgv-page"));
    const [first, second, third, fourth] = pages;
    expect.assert(
      first !== undefined && second !== undefined && third !== undefined && fourth !== undefined,
    );
    const bounds = () => pages.map((page) => page.getBoundingClientRect());
    const [a, b, c, d] = bounds();
    expect.assert(a !== undefined && b !== undefined && c !== undefined && d !== undefined);

    expect(first.dataset.pageSide).toBe(startPageSide);
    const pairRight = startPageSide === "right" ? a : b;
    const pairLeft = startPageSide === "right" ? b : c;
    const nextRow = startPageSide === "right" ? c : d;
    expect(pairRight.top).toBeCloseTo(pairLeft.top, 1);
    expect(pairRight.left).toBeCloseTo(pairLeft.right, 1);
    expect(nextRow.top).toBeGreaterThan(pairLeft.bottom);

    await screen.rerender(<NovelViewer composed={composed} typography={typography} />);

    const [singleFirst, singleSecond] = bounds();
    expect.assert(singleFirst !== undefined && singleSecond !== undefined);
    expect(first.dataset.pageSide).toBe("right");
    expect(singleSecond.top).toBeGreaterThan(singleFirst.bottom);
    expect(singleSecond.left).toBeCloseTo(singleFirst.left, 1);
  });
}

test("fits the full spread when switching from single pages", async ({ renderViewer }) => {
  let singleZoom = 0;
  let spreadZoom = 0;
  const { screen, composed, typography } = await renderViewer(
    { text: "あ" },
    {
      fit: true,
      zoom: {
        value: 100,
        min: 1,
        max: 200,
        step: 1,
        onChange: (value) => {
          singleZoom = value;
        },
      },
    },
  );
  singleZoom = 0;
  screen.container.style.width = "400px";
  screen.container.style.height = "1000px";
  const viewport = screen.container.querySelector<HTMLElement>(".kgv-viewport");
  expect.assert(viewport !== null);
  const expectedZoom = (paperWidthMm: number) => {
    const viewportStyle = getComputedStyle(viewport);
    return fitZoom({
      viewportWidthPx:
        viewport.clientWidth -
        Number.parseFloat(viewportStyle.paddingInlineStart) -
        Number.parseFloat(viewportStyle.paddingInlineEnd),
      viewportHeightPx:
        viewport.clientHeight -
        Number.parseFloat(viewportStyle.paddingBlockStart) -
        Number.parseFloat(viewportStyle.paddingBlockEnd),
      paperWidthMm,
      paperHeightMm: composed.layout.geometry.paperHeightMm,
      min: 1,
      max: 200,
      step: 1,
    });
  };
  await expect.poll(() => singleZoom).toBe(expectedZoom(composed.layout.geometry.paperWidthMm));

  await screen.rerender(
    <NovelViewer
      composed={composed}
      typography={typography}
      fit
      spread
      zoom={{
        value: 100,
        min: 1,
        max: 200,
        step: 1,
        onChange: (value) => {
          spreadZoom = value;
        },
      }}
    />,
  );

  await expect.poll(() => spreadZoom).toBe(expectedZoom(composed.layout.geometry.paperWidthMm * 2));
  expect(spreadZoom).toBeLessThan(singleZoom);
});

for (const [from, to] of [
  [100, 50],
  [50, 100],
] as const) {
  test(`keeps the reading position when the zoom changes from ${from}% to ${to}%`, async ({
    renderViewer,
  }) => {
    const zoom = (value: number) => ({ value, min: 1, max: 200, step: 1, onChange: () => {} });
    const { screen, composed, typography } = await renderViewer(
      { text: "あ\n".repeat(200), flow },
      { zoom: zoom(from) },
    );
    screen.container.style.height = "600px";
    const viewport = screen.container.querySelector<HTMLElement>(".kgv-viewport");
    const target = screen.container.querySelectorAll<HTMLElement>(".kgv-page")[12];
    expect.assert(viewport !== null && target !== undefined);
    // 画面の上端が、ページのどこにあるか（ページの高さに対する割合）
    const position = () => {
      const page = target.getBoundingClientRect();
      return (viewport.getBoundingClientRect().top - page.top) / page.height;
    };
    viewport.scrollTop += (0.25 - position()) * target.offsetHeight;
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
    expect(position()).toBeCloseTo(0.25, 1);

    await screen.rerender(
      <NovelViewer composed={composed} typography={typography} zoom={zoom(to)} />,
    );

    expect(position()).toBeCloseTo(0.25, 1);
  });
}

// 最後の空行は組版されないので、本文のある行で終える
const sourceLines = Array.from({ length: 59 }, (_, index) =>
  index % 7 === 3 ? "" : `${index}行目の本文です。`,
);

for (const [name, lineBreak] of [
  ["LF", "\n"],
  ["CRLF", "\r\n"],
] as const) {
  test(`locates every line where it is drawn, with ${name} line breaks`, async ({
    renderViewer,
  }) => {
    const { screen, composed } = await renderViewer({ text: sourceLines.join(lineBreak), flow });
    const viewport = screen.container.querySelector<HTMLElement>(".kgv-viewport");
    expect.assert(viewport !== null);
    const pageElements = [...screen.container.querySelectorAll<HTMLElement>(".kgv-page")];
    await expect
      .poll(() => screen.container.querySelectorAll('.kgv-page[aria-busy="true"]').length)
      .toBe(0);
    const drawn = [
      ...screen.container.querySelectorAll<HTMLElement>(".kgv-line:not([data-padding])"),
    ];
    const source = sourceLines.join("\n");
    let offset = 0;

    for (const [index, line] of sourceLines.entries()) {
      const point = locateSource(composed, { source, offset }, (page) => pageSideAt(page, "right"));
      expect.assert(point !== null);
      const page = pageElements[point.pageIndex]?.getBoundingClientRect();
      expect.assert(page !== undefined);
      const scale = page.width / composed.layout.geometry.paperWidthMm;
      const box = drawn[index]?.getBoundingClientRect();
      expect.assert(box !== undefined);

      expect(page.left + point.xMm * scale).toBeCloseTo((box.left + box.right) / 2, 0);
      expect(page.top + point.yMm * scale).toBeCloseTo(box.top, 0);
      offset += line.length + 1;
    }
    expect(pageElements.length).toBeGreaterThan(1);
  });
}

test("scrolls to a source position only when it is out of view", async ({ renderViewer }) => {
  const ref = createRef<NovelViewHandle>();
  const { screen, composed } = await renderViewer({ text: sourceLines.join("\n"), flow }, { ref });
  screen.container.style.height = "600px";
  const viewport = screen.container.querySelector<HTMLElement>(".kgv-viewport");
  expect.assert(viewport !== null);
  const { source } = composed.parsed;

  ref.current?.scrollToSource({ source, offset: 1 });
  await new Promise(requestAnimationFrame);
  const atVisibleLine = viewport.scrollTop;
  ref.current?.scrollToSource({ source, offset: source.length });

  expect(atVisibleLine).toBe(0);
  await expect.poll(() => viewport.scrollTop).toBeGreaterThan(0);
  expect(ref.current?.getVisiblePage()).toBe(composed.layout.pages.length - 1);
});

test("waits for the result of the edited text before scrolling to it", async ({ renderViewer }) => {
  const ref = createRef<NovelViewHandle>();
  const { screen, typography } = await renderViewer({ text: "短い本文", flow }, { ref });
  screen.container.style.height = "600px";
  const viewport = screen.container.querySelector<HTMLElement>(".kgv-viewport");
  expect.assert(viewport !== null);
  const source = sourceLines.join("\n");
  const parsed = parseManuscript(source);
  expect.assert(parsed.ok);
  const edited = composeManuscript(parsed.value, {
    composer: novelComposer,
    settings: NovelCompositionSettings.defaults,
  });
  expect.assert(edited.ok);

  ref.current?.scrollToSource({ source, offset: source.length });
  await new Promise(requestAnimationFrame);
  const beforeResult = viewport.scrollTop;
  await screen.rerender(<NovelViewer ref={ref} composed={edited.value} typography={typography} />);

  expect(beforeResult).toBe(0);
  await expect.poll(() => viewport.scrollTop).toBeGreaterThan(0);
});

test("selects manuscript characters natively without a break between each glyph", async ({
  renderViewer,
}) => {
  const { screen } = await renderViewer({ text: "[b:あいうえお]", parser: pixivParser, flow });
  const glyphs = screen.container.querySelectorAll(".kgv-glyph");
  const firstGlyph = [...glyphs].at(0);
  const lastGlyph = [...glyphs].at(-1);
  expect.assert(firstGlyph !== undefined);
  expect.assert(lastGlyph !== undefined);
  const first = firstGlyph.firstChild;
  const last = lastGlyph.firstChild;
  expect.assert(first !== null);
  expect.assert(last !== null);
  const selection = window.getSelection();
  expect.assert(selection !== null);
  const range = document.createRange();
  range.setStart(first, 0);
  expect.assert(last.textContent !== null);
  range.setEnd(last, last.textContent.length);

  selection.removeAllRanges();
  selection.addRange(range);

  expect(selection.toString()).toBe("あいうえお");
  const event = new ClipboardEvent("copy", { bubbles: true, cancelable: true });
  expect.assert(first.parentElement !== null);
  first.parentElement.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
  selection.removeAllRanges();
});

test("shows hover diagnostics that stay open for text selection and close with Escape", async ({
  renderViewer,
}) => {
  const { screen, diagnostics } = await renderViewer({ text: "　数字は2026年。", flow });
  const diagnostic = diagnostics.find(({ origin }) => origin.id === "kg/max-arabic-numeral-digits");
  expect.assert(diagnostic !== undefined);
  const marker = screen.getByRole("button", {
    name: `${diagnostic.location.start.line}行${diagnostic.location.start.column}列: ${diagnostic.message}`,
  });

  const viewer = screen.container.querySelector<HTMLElement>(".kgv-viewer");
  expect.assert(viewer !== null);
  viewer.style.setProperty("--kgv-panel-text", "rgb(30, 60, 90)");

  await marker.hover();

  const message = screen.getByText(diagnostic.message, { exact: true });
  await expect.element(message).toBeVisible();
  await message.hover();
  await new Promise((resolve) => setTimeout(resolve, 500));
  await expect.element(message).toBeVisible();
  const description = screen.container.querySelector(".kgv-diagnostic-description");
  expect.assert(description !== null);
  expect(description.closest(".kgv-viewer")).toBe(viewer);
  expect(getComputedStyle(description).color).toBe("rgb(30, 60, 90)");
  const range = document.createRange();
  range.selectNodeContents(description);
  const selection = window.getSelection();
  expect.assert(selection !== null);
  selection.removeAllRanges();
  selection.addRange(range);
  expect(selection.toString()).toBe(diagnostic.message);
  selection.removeAllRanges();
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => screen.container.querySelector(".kgv-diagnostic-popover")).toBeNull();
});

test("shows diagnostics when hovering the text while keeping glyphs natively selectable", async ({
  renderViewer,
}) => {
  const { screen, diagnostics } = await renderViewer({ text: "　数字は2026年。", flow });
  const diagnostic = diagnostics[0];
  expect.assert(diagnostic !== undefined);
  const cell = screen.container.querySelector<HTMLElement>(".kgv-cell[data-diagnostic]");
  expect.assert(cell !== null);
  expect(cell.tagName).toBe("SPAN");
  expect(cell.closest("button")).toBeNull();

  await userEvent.hover(cell);

  await expect.element(screen.getByText(diagnostic.message, { exact: true })).toBeVisible();
  const popup = screen.container.querySelector<HTMLElement>(".kgv-diagnostic-popover");
  expect.assert(popup !== null);
  const line = cell.closest(".kgv-line");
  expect.assert(line !== null);
  await expect
    .poll(() => {
      const popupRect = popup.getBoundingClientRect();
      const lineRect = line.getBoundingClientRect();
      return popupRect.right <= lineRect.left || popupRect.left >= lineRect.right;
    })
    .toBe(true);
  const selection = window.getSelection();
  expect.assert(selection !== null);
  const range = document.createRange();
  range.selectNodeContents(cell);
  selection.removeAllRanges();
  selection.addRange(range);
  expect(selection.toString()).toBe(cell.textContent);
  selection.removeAllRanges();
});

test("sizes diagnostic details to the manuscript container at the same viewport width", async ({
  renderViewer,
}) => {
  await page.viewport(1280, 900);
  const { screen } = await renderViewer({ text: "　言葉を探して………", flow });
  const viewer = screen.container.querySelector<HTMLElement>(".kgv-viewer");
  const cell = screen.container.querySelector<HTMLElement>(".kgv-cell[data-diagnostic]");
  expect.assert(viewer !== null && cell !== null);
  viewer.style.inlineSize = "1000px";

  await userEvent.hover(cell);

  await expect
    .poll(() => {
      const description = screen.container.querySelector<HTMLElement>(
        ".kgv-diagnostic-description",
      );
      expect.assert(description !== null);
      return description.getBoundingClientRect().height;
    })
    .toBeLessThan(22);

  viewer.style.inlineSize = "240px";
  await userEvent.hover(cell);

  await expect
    .poll(
      () =>
        screen.container.querySelector(".kgv-diagnostic-popover")?.getBoundingClientRect().width,
    )
    .toBeLessThanOrEqual(208);
  const description = screen.container.querySelector<HTMLElement>(".kgv-diagnostic-description");
  expect.assert(description !== null);
  expect(description.getBoundingClientRect().height).toBeGreaterThan(22);
});

test("shows a blank page until the first result, and keeps the zoom", async () => {
  const settings = NovelCompositionSettings.defaults;
  const parsed = parseManuscript("本文");
  expect.assert(parsed.ok);
  const result = composeManuscript(parsed.value, { composer: novelComposer, settings });
  expect.assert(result.ok);
  const typography = {
    fontFaces: [],
    fontPreset: settings.appearance.fontPreset,
    fontFamily: "serif",
    dispose: () => {},
  };
  const viewer = (composed: NovelComposedManuscript | null) => (
    <div style={{ width: 600, height: 400 }}>
      <NovelViewer composed={composed} settings={settings} typography={typography} fit />
    </div>
  );

  const screen = await render(viewer(null));
  const page = screen.container.querySelector(".kgv-page");
  const busy = screen.container.querySelector(".kgv-viewer[aria-busy]") !== null;
  await expect.poll(() => page?.getBoundingClientRect().height).toBeLessThan(400);
  const size = page?.getBoundingClientRect().toJSON() as unknown;
  await screen.rerender(viewer(result.value));

  expect(busy).toBe(true);
  expect(screen.container.querySelector(".kgv-viewer[aria-busy]")).toBeNull();
  expect(screen.container.querySelectorAll(".kgv-page")).toHaveLength(1);
  expect(screen.container.querySelectorAll(".kgv-glyph")).toHaveLength(2);
  expect(screen.container.querySelector(".kgv-page")?.getBoundingClientRect().toJSON()).toEqual(
    size,
  );
});

test("draws the text frames with the result, and redraws only what changes", async () => {
  const parsed = parseManuscript("本文");
  expect.assert(parsed.ok);
  const { value: manuscript } = parsed;
  const settingsOf = (text: string): NovelCompositionSettings => ({
    ...NovelCompositionSettings.defaults,
    frames: [
      {
        page: "first",
        text,
        rightMm: 0,
        topMm: 0,
        widthMm: 10,
        heightMm: 40,
        fontSizeQ: 16,
        linePitchQ: 24,
      },
    ],
  });
  const typography = {
    fontFaces: [],
    fontPreset: NovelCompositionSettings.defaults.appearance.fontPreset,
    fontFamily: "serif",
    dispose: () => {},
  };
  const viewer = (text: string, ready = true) => {
    const settings = settingsOf(text);
    const result = composeManuscript(manuscript, { composer: novelComposer, settings });
    expect.assert(result.ok);
    return (
      <NovelViewer
        composed={ready ? result.value : null}
        settings={settings}
        typography={typography}
      />
    );
  };
  const frames = (container: Element) =>
    Array.from(container.querySelectorAll(".kgv-text-frame"), (frame) =>
      Array.from(frame.querySelectorAll(".kgv-glyph"), drawnText).join(""),
    );

  const screen = await render(viewer("題名", false));
  const blank = frames(screen.container);
  await screen.rerender(viewer("題名"));
  const first = frames(screen.container);
  const text = screen.container.querySelector(".kgv-page-text");
  await screen.rerender(viewer("別の題"));

  expect(blank).toEqual([]);
  expect(first).toEqual(["題名"]);
  expect(frames(screen.container)).toEqual(["別の題"]);
  expect.assert(text !== null);
  expect(drawnText(text).trim()).toBe("別の題\n本文");
});

test("fits a page of another paper size before it is painted", async ({ onTestFinished }) => {
  const viewer = (paper: "a5" | "a6") => (
    <NovelViewer
      composed={null}
      settings={NovelCompositionSettings.forPaper(paper, NovelCompositionSettings.defaults)}
      fit
    />
  );
  const container = document.createElement("div");
  container.style.width = "600px";
  container.style.height = "400px";
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(() => {
    root.unmount();
    container.remove();
  });
  const pageHeight = () => container.querySelector(".kgv-page")?.getBoundingClientRect().height;
  root.render(viewer("a6"));
  await expect.poll(pageHeight).toBeLessThan(400);
  // 描画より前に呼ばれるので、画面に出る大きさだけを見られる
  const heights: Array<number | undefined> = [];
  const observer = new MutationObserver(() => {
    heights.push(pageHeight());
  });
  observer.observe(container, { attributes: true, subtree: true });
  onTestFinished(() => {
    observer.disconnect();
  });

  root.render(viewer("a5"));
  await expect.poll(() => heights.length).toBeGreaterThan(0);

  expect(Math.max(...heights.map((height) => height ?? Infinity))).toBeLessThan(400);
});
