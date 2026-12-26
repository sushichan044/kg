import {
  composeManuscript,
  ManuscriptResult,
  pixivParser,
  NovelCompositionSettings,
  parseManuscript,
} from "@sushichan044/kg-core";
import type { FontPresetId, PageSpacing, TextFrame } from "@sushichan044/kg-core";
import { snapdom } from "@zumer/snapdom";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
// `?url` は Vite が URL を返す
// eslint-disable-next-line import/default
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { createElement, createRef } from "react";
import { expect, test as base } from "vite-plus/test";
import { commands, server } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { exportPdf } from "./export-pdf";
import type { ExportPdfOptions } from "./export-pdf";
import { ManuscriptPage } from "./ManuscriptPage";
import { pageStyle } from "./page-style";
import { loadTypography } from "./typography";
import type { ReadyTypography } from "./typography";

import "./styles.css";

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const DPI = 200;
// ブラウザーは字の位置を画面の画素に丸めるので、拡大して描いてから縮め、丸めの分を小さくする
const SCREEN_ZOOM = 400;
const POINTS_PER_MM = 72 / 25.4;

// 同じ位置とみなすずれ（画素） Linux の WebKit は、最小の HTML でも縦組みの正立の字だけを
// 字の大きさの 0.12 倍右下に描く。書体の値に合うのは Chromium と PDF のほう
const reachFor = (fontSizeQ: number) =>
  server.browser === "webkit" ? Math.ceil(((0.12 * fontSizeQ) / 4 / 25.4) * DPI) + 1 : 2;
const REACH = reachFor(NovelCompositionSettings.defaults.appearance.fontSizeQ);

// 描き方の分かれる字を、ひととおり入れる
const SOURCE = `　[[rb:吾輩 > わがはい]]は[b:太い猫word]で[i:斜めの犬slant]ある。名前は、まだ無い。
「どこで生れたか、とんと見当がつかぬ」と言った！？
　ニャーニャー……泣いていた事だけは――[[rb:記憶 > きおく]]している。
　2026年12月、OKとEnglish wordsを100回。ｶﾞｷﾞとあ゙ッ。
　（括弧）と〝引用〟、ゃゅょっァィゥ、${"長い段落を続ける。".repeat(160)}`;

type Subject = Readonly<{
  typography: ReadyTypography;
  source?: string;
  spacing?: PageSpacing;
  leading?: number;
  frames?: readonly TextFrame[];
}>;

const test = base.extend<{
  load: (fontPreset: FontPresetId) => Promise<ReadyTypography>;
}>({
  load: async ({}, use) => {
    const loaded: ReadyTypography[] = [];
    await use(async (fontPreset) => {
      const typography = await loadTypography({ fontPreset });
      expect.assert(typography.ok);
      loaded.push(typography.value);
      return typography.value;
    });
    for (const typography of loaded) typography.dispose();
  },
});

function compose({ typography, source = SOURCE, spacing, leading = 0, frames = [] }: Subject) {
  const standard = NovelCompositionSettings.forPaper("a5", NovelCompositionSettings.defaults);
  const placed =
    spacing === undefined
      ? ManuscriptResult.succeed(standard)
      : NovelCompositionSettings.forMargins(spacing, standard);
  expect.assert(placed.ok);
  const base = placed.value;
  const parsed = parseManuscript(source, { parser: pixivParser });
  expect.assert(parsed.ok);
  const composed = composeManuscript(typography.prepare(parsed.value).parsed, {
    composer: typography.composer,
    settings: {
      ...base,
      appearance: { ...base.appearance, fontPreset: typography.fontPreset },
      offsets: { ...base.offsets, document: { leading, trailing: 0 } },
      frames,
    },
  });
  expect.assert(composed.ok);
  return composed.value;
}

async function exported(options: ExportPdfOptions) {
  const result = await exportPdf(options);
  expect.assert(result.ok);
  const text = Array.from(result.value, (byte) => String.fromCodePoint(byte)).join("");
  // pdf.js は渡したバッファーを Worker に移すので、写しを渡す
  const pdf = await getDocument({ data: result.value.slice() }).promise;
  return { text, pdf };
}

// 各ページの描画の命令
async function pageContents(file: string): Promise<string[]> {
  return Promise.all(
    [...file.matchAll(/\/Contents (\d+) 0 R/g)].map(async ([, ref]) => {
      const start = file.indexOf("stream\n", file.indexOf(`\n${ref} 0 obj\n`)) + "stream\n".length;
      const bytes = Uint8Array.from(file.slice(start, file.indexOf("\nendstream", start)), (byte) =>
        byte.charCodeAt(0),
      );
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
      return new Response(stream).text();
    }),
  );
}

type Ink = Readonly<{ width: number; height: number; lightness: Uint8Array }>;

function inkOf(canvas: HTMLCanvasElement): Ink {
  const { width, height } = canvas;
  const context = canvas.getContext("2d");
  expect.assert(context !== null);
  const { data } = context.getImageData(0, 0, width, height);
  const lightness = Uint8Array.from({ length: width * height }, (_, index) => data[index * 4] ?? 0);
  return { width, height, lightness };
}

async function drawPdfPage(pdf: PDFDocumentProxy, index: number): Promise<Ink> {
  const page = await pdf.getPage(index + 1);
  const viewport = page.getViewport({ scale: DPI / 72 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return inkOf(canvas);
}

async function drawScreenPage(
  composed: ExportPdfOptions["composed"],
  typography: ReadyTypography,
  page: Readonly<{ index: number; showPageNumber?: boolean; startPageNumber?: number }> &
    Pick<ExportPdfOptions, "startPageSide">,
  { width, height }: Ink,
): Promise<Ink> {
  const paper = createRef<HTMLDivElement>();
  await render(
    createElement(ManuscriptPage, { composed, typography, ...page, showGrid: false, ref: paper }),
  );
  expect.assert(paper.current !== null);
  const enlarged = pageStyle(composed, typography.fontFamily, SCREEN_ZOOM);
  for (const [name, value] of Object.entries(enlarged))
    paper.current.style.setProperty(name, String(value));
  return inkOf(
    await snapdom.toCanvas(paper.current, {
      width,
      height,
      dpr: 1,
      backgroundColor: "#ffffff",
      embedFonts: true,
      localFonts: typography.fontFaces.map((face) => ({ ...face })),
    }),
  );
}

// 片方だけにある字の画素の割合 細い線の濃さは描き方で変わるので、濃い画素の近くに薄い画素も無いときだけ数える
function strayRatio(from: Ink, to: Ink, reach: number): number {
  let ink = 0;
  let stray = 0;
  for (let y = reach; y < from.height - reach; y += 1)
    for (let x = reach; x < from.width - reach; x += 1) {
      if ((from.lightness[y * from.width + x] ?? 255) > 96) continue;
      ink += 1;
      let near = false;
      for (let dy = -reach; dy <= reach && !near; dy += 1)
        for (let dx = -reach; dx <= reach && !near; dx += 1)
          near = (to.lightness[(y + dy) * to.width + x + dx] ?? 255) < 200;
      if (!near) stray += 1;
    }
  expect.assert(ink > 0);
  return stray / ink;
}

test.for([
  { fontPreset: "mincho", index: 0, folio: {} },
  { fontPreset: "mincho", index: 1, folio: { startPageNumber: 108 } },
  { fontPreset: "mincho", index: 1, folio: { showPageNumber: false } },
  { fontPreset: "genei-koburi", index: 0, folio: {} },
] as const)(
  "draws page $index in $fontPreset with $folio as the screen does",
  { timeout: 60_000 },
  async ({ fontPreset, index, folio }, { load }) => {
    const typography = await load(fontPreset);
    const composed = compose({ typography });
    expect.assert(composed.layout.pages.length > 1);

    const { pdf } = await exported({ composed, typography, title: "見本", ...folio });

    const printed = await drawPdfPage(pdf, index);
    const screen = await drawScreenPage(composed, typography, { index, ...folio }, printed);
    expect(strayRatio(printed, screen, REACH)).toBeLessThan(0.001);
    expect(strayRatio(screen, printed, REACH)).toBeLessThan(0.001);
  },
);

test.for([
  { index: 0, topMm: 10 },
  { index: 1, topMm: 10 },
  // ノンブルと本文の間に、全角 1 字分が入らない余白
  { index: 0, topMm: 4 },
])(
  "draws page $index with a top margin of $topMm mm as the screen does",
  { timeout: 60_000 },
  async ({ index, topMm }, { load }) => {
    const typography = await load("mincho");
    const spacing = { topMm, bottomMm: 10, innerMm: 15, outerMm: 8, stageGapMm: 10 };
    const composed = compose({ typography, spacing });
    expect.assert(composed.layout.pages.length > 1);

    const { pdf } = await exported({ composed, typography, title: "見本", startPageSide: "left" });

    const printed = await drawPdfPage(pdf, index);
    const screen = await drawScreenPage(
      composed,
      typography,
      { index, startPageSide: "left" },
      printed,
    );
    expect(strayRatio(printed, screen, REACH)).toBeLessThan(0.001);
    expect(strayRatio(screen, printed, REACH)).toBeLessThan(0.001);
  },
);

test("writes a PDF/X-1a file in black ink only", async ({ load }) => {
  const typography = await load("genei-koburi");
  const composed = compose({ typography });

  const { text, pdf } = await exported({ composed, typography, title: "吾輩は猫である" });

  expect(text.startsWith("%PDF-1.3\n")).toBe(true);
  expect(text).toContain("/GTS_PDFXVersion (PDF/X-1:2001) /GTS_PDFXConformance (PDF/X-1a:2001)");
  expect(text).toContain("/OutputConditionIdentifier (JC200103)");
  const { info } = await pdf.getMetadata();
  expect(info).toMatchObject({ Title: "吾輩は猫である" });
  const contents = await pageContents(text);
  expect(contents).toHaveLength(composed.layout.pages.length);
  // 色を選ぶ命令は、グレーの 0（墨 100%）だけ
  const colors = contents.flatMap((content) =>
    content.match(/\S+ (?:g|G|rg|RG|k|K|cs|CS|scn?|SCN?)\b/g),
  );
  expect(new Set(colors)).toEqual(new Set(["0 g", "0 G"]));
});

// 中身は CI が scripts/check-pdf で、kg の外の検証ツールに確かめさせる
test.for([
  { fontPreset: "mincho", bleedMm: 0 },
  { fontPreset: "genei-koburi", bleedMm: 3 },
] as const)(
  "saves a $fontPreset sample for the external validators",
  async ({ fontPreset, bleedMm }, { load }) => {
    const typography = await load(fontPreset);
    const composed = compose({ typography });

    const result = await exportPdf({ composed, typography, title: "見本", bleedMm });

    expect.assert(result.ok);
    await commands.writeFile(
      `${server.config.root}/.vitest/pdf/${server.browser}-${fontPreset}.pdf`,
      Array.from(result.value, (byte) => String.fromCodePoint(byte)).join(""),
      "latin1",
    );
  },
);

test.for([
  { bleedMm: undefined, media: [148, 210], trim: [0, 0, 148, 210] },
  { bleedMm: 3, media: [154, 216], trim: [3, 3, 151, 213] },
])(
  "keeps the finished size with a bleed of $bleedMm",
  async ({ bleedMm, media, trim }, { load }) => {
    const typography = await load("mincho");
    const composed = compose({ typography });

    const { text, pdf } = await exported({
      composed,
      typography,
      title: "見本",
      ...(bleedMm === undefined ? {} : { bleedMm }),
    });

    const [, , width, height] = (await pdf.getPage(1)).view;
    expect(width).toBeCloseTo((media[0] ?? 0) * POINTS_PER_MM, 3);
    expect(height).toBeCloseTo((media[1] ?? 0) * POINTS_PER_MM, 3);
    const trimBox = /\/TrimBox \[([^\]]+)\]/.exec(text)?.[1]?.split(" ").map(Number);
    expect(trimBox?.map((edge) => Math.round((edge / POINTS_PER_MM) * 1000) / 1000)).toEqual(trim);
  },
);

test("moves the page by the bleed without scaling it", async ({ load }) => {
  const typography = await load("mincho");
  const composed = compose({ typography });

  const finished = await exported({ composed, typography, title: "見本" });
  const bled = await exported({ composed, typography, title: "見本", bleedMm: 25.4 });

  const plain = await drawPdfPage(finished.pdf, 0);
  const moved = await drawPdfPage(bled.pdf, 0);
  const lightness = plain.lightness.map(
    (_, index) =>
      moved.lightness[
        (Math.floor(index / plain.width) + DPI) * moved.width + (index % plain.width) + DPI
      ] ?? 0,
  );
  expect(strayRatio(plain, { ...plain, lightness }, 1)).toBe(0);
});

test("reports the characters that the font cannot embed", async ({ load }) => {
  const typography = await load("mincho");
  const composed = compose({ typography, source: `猫🐈と犬。\n${"長い段落。".repeat(300)}🐈と𓀀` });
  expect.assert(composed.layout.pages.length > 1);

  const result = await exportPdf({ composed, typography, title: "見本" });

  expect(result).toEqual({
    ok: false,
    error: {
      kind: "missing-glyphs",
      glyphs: [
        { text: "🐈", pages: [0, composed.layout.pages.length - 1] },
        { text: "𓀀", pages: [composed.layout.pages.length - 1] },
      ],
    },
  });
});

test("stops with the reason of the abort", async ({ load }) => {
  const typography = await load("mincho");
  const reason = new Error("cancelled");

  const result = exportPdf({
    composed: compose({ typography }),
    typography,
    title: "見本",
    signal: AbortSignal.abort(reason),
  });

  await expect(result).rejects.toBe(reason);
});

test("rejects a negative bleed", async ({ load }) => {
  const typography = await load("mincho");

  const result = exportPdf({
    composed: compose({ typography }),
    typography,
    title: "見本",
    bleedMm: -1,
  });

  await expect(result).rejects.toThrow(RangeError);
});

// 左右どちらのページでも、折り返しても、字の大きさが本文と違っても、画面と同じ位置に描く
test.for([
  { fontPreset: "mincho", startPageSide: "right" },
  { fontPreset: "genei-koburi", startPageSide: "left" },
] as const)(
  "draws text frames in $fontPreset on the $startPageSide page as the screen does",
  { timeout: 60_000 },
  async ({ fontPreset, startPageSide }, { load }) => {
    const typography = await load(fontPreset);
    const shared = { page: "first", topMm: 0, heightMm: 80, linePitchQ: 24 } as const;
    const composed = compose({
      typography,
      source: "本文です。",
      leading: 6,
      frames: [
        {
          ...shared,
          text: "吾輩は“猫”である！？　Hello World、ｶﾞｷﾞと12月のあ゙ッ――長い題名を折り返す",
          rightMm: -1,
          widthMm: 14,
          fontSizeQ: 18,
        },
        { ...shared, text: "夏目漱石", rightMm: 18, widthMm: 5, fontSizeQ: 10, align: "end" },
      ],
    });
    expect(composed.layout.frames[0]?.lines.length).toBeGreaterThan(1);

    const { pdf } = await exported({ composed, typography, title: "見本", startPageSide });

    const printed = await drawPdfPage(pdf, 0);
    const screen = await drawScreenPage(composed, typography, { index: 0, startPageSide }, printed);
    expect(strayRatio(printed, screen, reachFor(18))).toBeLessThan(0.001);
    expect(strayRatio(screen, printed, reachFor(18))).toBeLessThan(0.001);
  },
);

test("draws a text frame of the body's size as the manuscript's own text", async ({ load }) => {
  const typography = await load("genei-koburi");
  const written = compose({ typography, source: "題名（猫）\n\nEnglish\n\n本文です。" });
  const { cellSizeMm, fontSizeQ, lineGapMm } = written.layout.geometry;
  const pitchMm = cellSizeMm + lineGapMm;
  const frame = {
    page: "first",
    topMm: 0,
    widthMm: cellSizeMm,
    heightMm: cellSizeMm * 27,
    fontSizeQ,
    linePitchQ: pitchMm * 4,
  } as const;
  const reserved = compose({
    typography,
    source: "本文です。",
    leading: 4,
    frames: [
      { ...frame, text: "題名（猫）", rightMm: 0 },
      { ...frame, text: "English", rightMm: pitchMm * 2 },
    ],
  });

  const framed = await exported({ composed: reserved, typography, title: "見本" });
  const plain = await exported({ composed: written, typography, title: "見本" });

  const actual = await drawPdfPage(framed.pdf, 0);
  const expected = await drawPdfPage(plain.pdf, 0);
  expect(strayRatio(actual, expected, 1)).toBe(0);
  expect(strayRatio(expected, actual, 1)).toBe(0);
});

test("reports the characters of a text frame that the font cannot embed", async ({ load }) => {
  const typography = await load("mincho");
  const composed = compose({
    typography,
    source: "本文です。",
    frames: [
      {
        page: "first",
        text: "猫🐈",
        rightMm: 0,
        topMm: 0,
        widthMm: 10,
        heightMm: 80,
        fontSizeQ: 16,
        linePitchQ: 24,
      },
    ],
  });

  const result = await exportPdf({ composed, typography, title: "見本" });

  expect(result).toEqual({
    ok: false,
    error: { kind: "missing-glyphs", glyphs: [{ text: "🐈", pages: [0] }] },
  });
});
