import { prepareTextForFont } from "@sushichan044/kg-core";
import type { FontPreset, NovelComposedManuscript } from "@sushichan044/kg-core";
import type { ShapeRequest } from "@sushichan044/kg-core/plugin";

import { annotationsForRange } from "./annotations";
import { glyphOrientation } from "./glyphs";
import type { HarfBuzzShaper, ShapedGlyph } from "./harfbuzz-shaper";
import { folioPlacement } from "./page-style";
import { renderPage } from "./rendered-page";
import type { RenderedCell } from "./rendered-page";
import { splitUprightHalfwidth } from "./upright-halfwidth";

/**
 * 紙の上に置いた字形 1 つ
 *
 * 原点は紙の左上で、y は下向き。`yMm` は字形の原点（ベースライン）の位置
 */
export type PlacedGlyph = Readonly<{
  id: number;
  weight: 400 | 700;
  /**
   * 太字の書体が無いので、輪郭を太らせて描く
   */
  embolden: boolean;
  /**
   * 斜めに傾けて描く
   */
  slant: boolean;
  /**
   * 右に 90 度倒して描く
   */
  sideways: boolean;
  xMm: number;
  yMm: number;
  sizeMm: number;
  /**
   * 横の縮尺 縦中横を全角 1 字分に収めるときに 1 より小さくなる
   */
  scaleX: number;
}>;

export type PageGlyphs = Readonly<{
  glyphs: readonly PlacedGlyph[];
  /**
   * 書体に字形の無い字
   */
  missing: readonly string[];
}>;

/**
 * 原稿の前に空けた行（`offsets.document.leading`）に描く字 題名や著者名に使う
 */
export type LeadingText = Readonly<{
  /**
   * 先頭のページの何行目に描くか 0 から数える
   */
  line: number;
  text: string;
  /**
   * 本文の字を 1 とした大きさ 既定は `1`
   */
  sizeEm?: number;
  /**
   * 行の始まりと終わりの、どちらにそろえるか 既定は `"start"`
   */
  align?: "start" | "end";
}>;

type Style = Readonly<{ bold: boolean; slant: boolean }>;

type Run = Readonly<{
  text: string;
  sizeMm: number;
  style: Style;
}>;

// 縦に積む字の部品 半角形だけは横組みの全角の箱に入れて積む
type StackPart = Readonly<{
  text: string;
  glyphs: readonly ShapedGlyph[];
  upright: boolean;
  advanceEm: number;
}>;

// 縦に進む字の並び 長さを測ってから、置く位置を決めて描く
type VerticalRun = Readonly<{
  lengthMm: number;
  draw: (centerMm: number, topMm: number) => void;
}>;

const graphemes = new Intl.Segmenter("ja", { granularity: "grapheme" });

const PLAIN: Style = { bold: false, slant: false };

const advanceOf = (glyphs: readonly ShapedGlyph[]) =>
  glyphs.reduce((sum, { advanceEm }) => sum + advanceEm, 0);

/**
 * 組版結果のページを、字形の並びに直す
 *
 * 位置の決め方は structural.css と同じ。画面のプレビューと同じ紙面になる
 */
export function createPagePlacer({
  composed,
  font,
  shaper,
  weights,
  leadingText = [],
}: Readonly<{
  composed: NovelComposedManuscript;
  font: FontPreset;
  shaper: HarfBuzzShaper;
  weights: ReadonlySet<400 | 700>;
  leadingText?: readonly LeadingText[];
}>): (index: number, side: "left" | "right", pageNumber: number | null) => PageGlyphs {
  const {
    settings: { flow },
    layout: { geometry, pages },
  } = composed;
  const cell = geometry.cellSizeMm;
  const { baselineEm } = shaper;
  const { features, westernKerning } = font.rendering;
  const western = { ...features, kern: westernKerning === "normal" ? 1 : 0 };
  const uprightHalfwidth = { ...features, kern: 0 };
  const cache = new Map<string, readonly ShapedGlyph[]>();

  const shape = (
    text: string,
    direction: ShapeRequest["direction"],
    requested: Readonly<Record<string, number>>,
    { bold }: Style,
  ): readonly ShapedGlyph[] => {
    const weight = bold && weights.has(700) ? 700 : 400;
    const key = `${direction}:${weight}:${requested["kern"]}:${text}`;
    const found = cache.get(key);
    if (found !== undefined) return found;
    const shaped = shaper.glyphs({ text, direction, weight, features: requested });
    cache.set(key, shaped);
    return shaped;
  };

  return (index, side, pageNumber) => {
    const page = pages[index];
    if (page === undefined) throw new RangeError(`There is no page ${index}`);
    const placed: PlacedGlyph[] = [];
    const missing: string[] = [];

    const put = (
      glyph: ShapedGlyph,
      { text, sizeMm, style }: Run,
      position: Readonly<{ xMm: number; yMm: number; sideways?: boolean; scaleX?: number }>,
    ) => {
      if (glyph.id === 0) {
        missing.push(graphemes.segment(text).containing(glyph.cluster)?.segment ?? text);
        return;
      }
      placed.push({
        id: glyph.id,
        weight: style.bold && weights.has(700) ? 700 : 400,
        embolden: style.bold && !weights.has(700),
        slant: style.slant,
        sideways: false,
        sizeMm,
        scaleX: 1,
        ...position,
      });
    };

    // 横組みの字の並びの左端を leftMm に、1 em の箱の上端を topMm に合わせて置く
    const drawHorizontal = (
      run: Run,
      glyphs: readonly ShapedGlyph[],
      leftMm: number,
      topMm: number,
      scaleX = 1,
    ) => {
      let pen = 0;
      for (const glyph of glyphs) {
        put(glyph, run, {
          xMm: leftMm + (pen + glyph.xEm) * scaleX * run.sizeMm,
          yMm: topMm + (baselineEm - glyph.yEm) * run.sizeMm,
          scaleX,
        });
        pen += glyph.advanceEm;
      }
    };

    // 立てた字を縦に積む
    const uprightRun = (run: Run): VerticalRun => {
      const parts = splitUprightHalfwidth(run.text).map(({ text, combined }): StackPart => {
        const glyphs = combined
          ? shape(text, "horizontal", uprightHalfwidth, run.style)
          : shape(text, "vertical", features, run.style);
        return { text, glyphs, upright: !combined, advanceEm: combined ? 1 : advanceOf(glyphs) };
      });
      const length = parts.reduce((sum, { advanceEm }) => sum + advanceEm, 0);
      return {
        lengthMm: length * run.sizeMm,
        draw: (centerMm, topMm) => {
          let pen = 0;
          for (const { text, glyphs, upright, advanceEm } of parts) {
            const part = { ...run, text };
            if (upright) {
              let glyphPen = pen;
              for (const glyph of glyphs) {
                put(glyph, part, {
                  xMm: centerMm + glyph.xEm * run.sizeMm,
                  yMm: topMm + (glyphPen - glyph.yEm) * run.sizeMm,
                });
                glyphPen += glyph.advanceEm;
              }
            } else {
              drawHorizontal(
                part,
                glyphs,
                centerMm - (advanceOf(glyphs) / 2) * run.sizeMm,
                topMm + pen * run.sizeMm,
              );
            }
            pen += advanceEm;
          }
        },
      };
    };

    const sidewaysRun = (run: Run): VerticalRun => {
      const glyphs = shape(run.text, "horizontal", western, run.style);
      return {
        lengthMm: advanceOf(glyphs) * run.sizeMm,
        draw: (centerMm, topMm) => {
          let pen = 0;
          for (const glyph of glyphs) {
            put(glyph, run, {
              // 箱の右端が、倒す前の上端になる
              xMm: centerMm + (0.5 - baselineEm + glyph.yEm) * run.sizeMm,
              yMm: topMm + (pen + glyph.xEm) * run.sizeMm,
              sideways: true,
            });
            pen += glyph.advanceEm;
          }
        },
      };
    };

    const drawCentered = (
      { lengthMm, draw }: VerticalRun,
      centerMm: number,
      topMm: number,
      heightMm: number,
    ) => {
      draw(centerMm, topMm + (heightMm - lengthMm) / 2);
    };

    const drawCell = (item: RenderedCell, style: Style, centerMm: number, lineTopMm: number) => {
      const topMm = lineTopMm + item.offsetEm * cell;
      const heightMm = item.advanceEm * cell;
      if (item.horizontal !== null) {
        const run = { text: item.horizontal.text, sizeMm: cell, style };
        const glyphs = shape(run.text, "horizontal", western, style);
        const scaleX = Math.min(1, 1 / item.horizontal.advanceEm);
        const leftMm = centerMm - (advanceOf(glyphs) / 2) * scaleX * cell;
        drawHorizontal(run, glyphs, leftMm, topMm + (heightMm - cell) / 2, scaleX);
        return;
      }
      const run = { text: item.drawnText, sizeMm: cell, style };
      const sideways = glyphOrientation(item.drawnText, item.presentation) === "sideways";
      drawCentered(sideways ? sidewaysRun(run) : uprightRun(run), centerMm, topMm, heightMm);
    };

    const drawLeadingText = (
      { text, sizeEm = 1, align = "start" }: LeadingText,
      centerMm: number,
      lineTopMm: number,
    ) => {
      const runs: Array<{ text: string; sideways: boolean }> = [];
      for (const { segment } of graphemes.segment(prepareTextForFont(text, font.id))) {
        const sideways = glyphOrientation(segment, "mixed") === "sideways";
        const last = runs.at(-1);
        if (last?.sideways === sideways) last.text += segment;
        else runs.push({ text: segment, sideways });
      }
      const measured = runs.map(({ text: part, sideways }) => {
        const run = { text: part, sizeMm: sizeEm * cell, style: PLAIN };
        return sideways ? sidewaysRun(run) : uprightRun(run);
      });
      const lengthMm = measured.reduce((sum, run) => sum + run.lengthMm, 0);
      let topMm = lineTopMm + (align === "end" ? flow.lineLengthEm * cell - lengthMm : 0);
      for (const run of measured) {
        run.draw(centerMm, topMm);
        topMm += run.lengthMm;
      }
    };

    const leftMm = side === "right" ? geometry.innerMm : geometry.outerMm;
    let stageTopMm = geometry.topMm;
    for (const [stageIndex, { lines }] of renderPage({ page, diagnostics: [] }).stages.entries()) {
      for (const [lineIndex, { line, cells, marks }] of lines.entries()) {
        const lineLeftMm = leftMm + (lines.length - 1 - lineIndex) * (cell + geometry.lineGapMm);
        if (index === 0 && stageIndex === 0) {
          for (const entry of leadingText)
            if (entry.line === lineIndex) drawLeadingText(entry, lineLeftMm + cell / 2, stageTopMm);
        }
        for (const item of cells) {
          if (item.kind === "space") continue;
          const annotations = annotationsForRange(line, item.range);
          const style = {
            bold: annotations.some(({ kind }) => kind === "bold"),
            slant: annotations.some(({ kind }) => kind === "italic"),
          };
          drawCell(item, style, lineLeftMm + cell / 2, stageTopMm);
        }
        const readings = line.annotations.flatMap((annotation) =>
          annotation.kind === "ruby"
            ? annotation.readingItems.map(({ value, placement }) => ({ text: value, placement }))
            : [],
        );
        const emphasis = marks.map(({ mark, placement }) => ({ text: mark, placement }));
        for (const { text, placement } of [...readings, ...emphasis]) {
          const sizeMm = placement.blockSizeEm * cell;
          drawCentered(
            uprightRun({ text, sizeMm, style: PLAIN }),
            // ルビと圏点の行送りの向きの位置は、行の右端から左へ測る
            lineLeftMm + cell - (placement.blockOffsetEm + placement.blockSizeEm / 2) * cell,
            stageTopMm + placement.inlineSpan.offsetEm * cell,
            placement.inlineSpan.advanceEm * cell,
          );
        }
      }
      stageTopMm += flow.lineLengthEm * cell + geometry.stageGapMm;
    }

    if (pageNumber === null) return { glyphs: placed, missing };
    const { sizeMm, topMm } = folioPlacement(geometry);
    const folio = { text: String(pageNumber), sizeMm, style: PLAIN };
    const digits = shape(folio.text, "horizontal", { kern: 1 }, PLAIN);
    drawHorizontal(
      folio,
      digits,
      side === "right"
        ? geometry.paperWidthMm - geometry.outerMm - advanceOf(digits) * sizeMm
        : geometry.outerMm,
      topMm,
    );
    return { glyphs: placed, missing };
  };
}
