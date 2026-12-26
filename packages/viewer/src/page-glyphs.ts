import type { FontPreset, NovelComposedManuscript } from "@sushichan044/kg-core";
import type { ShapeRequest } from "@sushichan044/kg-core/plugin";

import { annotationsForRange } from "./annotations";
import { glyphOrientation } from "./glyphs";
import type { HarfBuzzShaper, ShapedGlyph } from "./harfbuzz-shaper";
import { pageContentAt } from "./page-content";
import { folioPlacement } from "./page-style";
import { renderPage } from "./rendered-page";
import type { RenderedCell, RenderedLine } from "./rendered-page";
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

type Style = Readonly<{ bold: boolean; slant: boolean }>;

type Run = Readonly<{
  text: string;
  sizeMm: number;
  style: Style;
}>;

// 縦に積む字の部品 半角形だけは横組みの全角の箱に入れて積む
type StackPart = Readonly<{ glyphs: readonly ShapedGlyph[]; upright: boolean; advanceEm: number }>;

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
}: Readonly<{
  composed: NovelComposedManuscript;
  font: FontPreset;
  shaper: HarfBuzzShaper;
  weights: ReadonlySet<400 | 700>;
}>): (index: number, side: "left" | "right", pageNumber: number | null) => PageGlyphs {
  const {
    settings: { flow },
    layout,
  } = composed;
  const { geometry } = layout;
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
    const content = pageContentAt(layout, index);
    if (content === undefined) throw new RangeError(`There is no page ${index}`);
    const placed: PlacedGlyph[] = [];
    const missing: string[] = [];

    const put = (
      glyph: ShapedGlyph,
      { text, sizeMm, style }: Run,
      position: Readonly<{ xMm: number; yMm: number; sideways?: boolean; scaleX?: number }>,
    ) => {
      if (glyph.id === 0) {
        missing.push(text);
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

    // 立てた字を、箱の中央に縦に積む
    const drawUpright = (run: Run, centerMm: number, topMm: number, heightMm: number) => {
      const parts = splitUprightHalfwidth(run.text).map(({ text, combined }): StackPart => {
        const glyphs = combined
          ? shape(text, "horizontal", uprightHalfwidth, run.style)
          : shape(text, "vertical", features, run.style);
        return { glyphs, upright: !combined, advanceEm: combined ? 1 : advanceOf(glyphs) };
      });
      const length = parts.reduce((sum, { advanceEm }) => sum + advanceEm, 0);
      let pen = (heightMm / run.sizeMm - length) / 2;
      for (const { glyphs, upright, advanceEm } of parts) {
        if (upright) {
          let glyphPen = pen;
          for (const glyph of glyphs) {
            put(glyph, run, {
              xMm: centerMm + glyph.xEm * run.sizeMm,
              yMm: topMm + (glyphPen - glyph.yEm) * run.sizeMm,
            });
            glyphPen += glyph.advanceEm;
          }
        } else {
          drawHorizontal(
            run,
            glyphs,
            centerMm - (advanceOf(glyphs) / 2) * run.sizeMm,
            topMm + pen * run.sizeMm,
          );
        }
        pen += advanceEm;
      }
    };

    const drawSideways = (run: Run, centerMm: number, topMm: number, heightMm: number) => {
      const glyphs = shape(run.text, "horizontal", western, run.style);
      let pen = (heightMm / run.sizeMm - advanceOf(glyphs)) / 2;
      for (const glyph of glyphs) {
        put(glyph, run, {
          // 箱の右端が、倒す前の上端になる
          xMm: centerMm + (0.5 - baselineEm + glyph.yEm) * run.sizeMm,
          yMm: topMm + (pen + glyph.xEm) * run.sizeMm,
          sideways: true,
        });
        pen += glyph.advanceEm;
      }
    };

    const drawCell = (
      item: RenderedCell,
      style: Style,
      cellMm: number,
      centerMm: number,
      lineTopMm: number,
    ) => {
      const topMm = lineTopMm + item.offsetEm * cellMm;
      const heightMm = item.advanceEm * cellMm;
      if (item.horizontal !== null) {
        const run = { text: item.horizontal.text, sizeMm: cellMm, style };
        const glyphs = shape(run.text, "horizontal", western, style);
        const scaleX = Math.min(1, 1 / item.horizontal.advanceEm);
        const leftMm = centerMm - (advanceOf(glyphs) / 2) * scaleX * cellMm;
        drawHorizontal(run, glyphs, leftMm, topMm + (heightMm - cellMm) / 2, scaleX);
        return;
      }
      const run = { text: item.drawnText, sizeMm: cellMm, style };
      if (glyphOrientation(item.drawnText, item.presentation) === "sideways")
        drawSideways(run, centerMm, topMm, heightMm);
      else drawUpright(run, centerMm, topMm, heightMm);
    };

    // こまの大きさが cellMm の行を、右上を (rightMm, topMm) に合わせて描く
    const drawLine = (
      { line, cells, marks }: RenderedLine,
      cellMm: number,
      rightMm: number,
      topMm: number,
    ) => {
      const centerMm = rightMm - cellMm / 2;
      for (const item of cells) {
        if (item.kind === "space") continue;
        const annotations = annotationsForRange(line, item.range);
        const style = {
          bold: annotations.some(({ kind }) => kind === "bold"),
          slant: annotations.some(({ kind }) => kind === "italic"),
        };
        drawCell(item, style, cellMm, centerMm, topMm);
      }
      const readings = line.annotations.flatMap((annotation) =>
        annotation.kind === "ruby"
          ? annotation.readingItems.map(({ value, placement }) => ({ text: value, placement }))
          : [],
      );
      const emphasis = marks.map(({ mark, placement }) => ({ text: mark, placement }));
      for (const { text, placement } of [...readings, ...emphasis]) {
        const sizeMm = placement.blockSizeEm * cellMm;
        drawUpright(
          { text, sizeMm, style: PLAIN },
          // ルビと圏点の行送りの向きの位置は、行の右端から左へ測る
          rightMm - (placement.blockOffsetEm + placement.blockSizeEm / 2) * cellMm,
          topMm + placement.inlineSpan.offsetEm * cellMm,
          placement.inlineSpan.advanceEm * cellMm,
        );
      }
    };

    const { stages, frames } = renderPage(content);
    const leftMm = side === "right" ? geometry.innerMm : geometry.outerMm;
    let stageTopMm = geometry.topMm;
    for (const { lines } of stages) {
      for (const [lineIndex, line] of lines.entries()) {
        const lineLeftMm = leftMm + (lines.length - 1 - lineIndex) * (cell + geometry.lineGapMm);
        drawLine(line, cell, lineLeftMm + cell, stageTopMm);
      }
      stageTopMm += flow.lineLengthEm * cell + geometry.stageGapMm;
    }
    const rightMm = leftMm + geometry.contentWidthMm;
    for (const frame of frames)
      for (const [lineIndex, line] of frame.lines.entries())
        drawLine(
          line,
          frame.cellSizeMm,
          rightMm - frame.rightMm - lineIndex * frame.linePitchMm,
          geometry.topMm + frame.topMm + line.offsetEm * frame.cellSizeMm,
        );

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
