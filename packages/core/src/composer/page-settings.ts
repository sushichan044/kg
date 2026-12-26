import * as v from "valibot";

import { A5_PAGE_FORMAT } from "../appearance/a5-page-format";
import type { ManuscriptAppearanceSettings } from "../appearance/appearance-settings";
import { FixedPageFormat } from "../appearance/fixed-page-format";
import { PaperSize } from "../appearance/paper-size";
import { readonlyObject } from "../internal/schema";
import { NovelFlowSettings } from "./novel-flow-settings";

const length = () => v.pipe(v.number(), v.finite(), v.minValue(0));
const ManuscriptPageSettingsSchema = readonlyObject({
  lineGapMm: length(),
  stageGapMm: length(),
  topMm: length(),
  bottomMm: length(),
  innerMm: length(),
  outerMm: length(),
});

export type ManuscriptPageSettings = v.InferOutput<typeof ManuscriptPageSettingsSchema>;

/**
 * 仕上がりの端から測った四方の余白と、その内側での行送りと段間
 *
 * `linePitchQ` は行の中心から次の行の中心までの長さで、文字サイズと同じ Q（0.25mm）で表す。
 * 行送りと段間を省くか `null` にすると、余白の内側を満たすように決まる
 */
export type PageSpacing = Pick<
  ManuscriptPageSettings,
  "topMm" | "bottomMm" | "innerMm" | "outerMm"
> &
  Readonly<{ linePitchQ?: number | null; stageGapMm?: number | null }>;

/**
 * 余白の内側に収まらない長さ 収まっている向きは 0 になる
 */
export type PageOverflow = Readonly<{ widthMm: number; heightMm: number }>;

const lineGapOf = ({ linePitchQ }: Pick<PageSpacing, "linePitchQ">, cellMm: number) =>
  linePitchQ === undefined || linePitchQ === null ? null : linePitchQ / 4 - cellMm;

// 割り切れるはずの字数や行数が、浮動小数点の誤差で 1 つ減るのを防ぐ
const wholeCount = (count: number) => Math.floor(count + 1e-9);

const clampCount = (key: keyof NovelFlowSettings, count: number) =>
  Math.min(NovelFlowSettings.ranges[key].max, Math.max(NovelFlowSettings.ranges[key].min, count));

export const ManuscriptPageSettings = {
  schema: ManuscriptPageSettingsSchema,
  defaults: A5_PAGE_FORMAT.page,

  /**
   * 決まった判型を持たない用紙サイズ（A5 判でも A6 判でもないもの）で、行間を二分、
   * 段間を全角2字分として、版面のグリッドを中央に置く。
   */
  centered: (
    flow: NovelFlowSettings,
    appearance: ManuscriptAppearanceSettings,
  ): ManuscriptPageSettings => {
    const cell = appearance.fontSizeQ / 4;
    const paper = PaperSize.of(appearance.paperSize);
    const lineGapMm = cell / 2;
    const stageGapMm = cell * 2;
    const horizontal =
      (paper.widthMm - flow.linesPerStage * cell - (flow.linesPerStage - 1) * lineGapMm) / 2;
    const vertical =
      (paper.heightMm -
        flow.stagesPerPage * flow.lineLengthEm * cell -
        (flow.stagesPerPage - 1) * stageGapMm) /
      2;

    return {
      lineGapMm,
      stageGapMm,
      topMm: vertical,
      bottomMm: vertical,
      innerMm: horizontal,
      outerMm: horizontal,
    };
  },

  /**
   * 余白の内側に、決まった字数、行数、段数の版面を置く
   *
   * 行送りと段間を指定して余りが出たときは、天とノドの余白を守り、地と小口を広げる
   */
  withinMargins: (
    { topMm, bottomMm, innerMm, outerMm, ...gaps }: PageSpacing,
    { lineLengthEm, linesPerStage, stagesPerPage }: NovelFlowSettings,
    appearance: ManuscriptAppearanceSettings,
  ): Readonly<{ page: ManuscriptPageSettings; overflow: PageOverflow }> => {
    const cell = appearance.fontSizeQ / 4;
    const givenLineGapMm = lineGapOf(gaps, cell);
    const paper = PaperSize.of(appearance.paperSize);
    const place = (areaMm: number, textMm: number, gapCount: number, gapMm: number | null) => {
      const spareMm = areaMm - textMm;
      if (gapCount === 0) return { gapMm: 0, restMm: spareMm };
      if (gapMm === null) return { gapMm: spareMm / gapCount, restMm: 0 };
      return { gapMm, restMm: spareMm - gapCount * gapMm };
    };
    const across = place(
      paper.widthMm - innerMm - outerMm,
      linesPerStage * cell,
      linesPerStage - 1,
      givenLineGapMm,
    );
    const down = place(
      paper.heightMm - topMm - bottomMm,
      stagesPerPage * lineLengthEm * cell,
      stagesPerPage - 1,
      gaps.stageGapMm ?? null,
    );
    // 自動で決める行間はルビの入る二分まで、段間は全角 1 字分までしか詰めない
    const shortage = ({ gapMm, restMm }: typeof across, gapCount: number, leastMm: number) => {
      const shortMm = Math.max(-restMm, gapCount * (leastMm - gapMm));
      return shortMm > 1e-6 ? shortMm : 0;
    };
    return {
      page: {
        lineGapMm: across.gapMm,
        stageGapMm: down.gapMm,
        topMm,
        bottomMm: bottomMm + down.restMm,
        innerMm,
        outerMm: outerMm + across.restMm,
      },
      overflow: {
        widthMm: shortage(across, linesPerStage - 1, givenLineGapMm ?? cell / 2),
        heightMm: shortage(down, stagesPerPage - 1, gaps.stageGapMm ?? cell),
      },
    };
  },

  /**
   * 余白の内側に、文字サイズと段数を変えずに入るだけの字数と行数
   */
  flowWithinMargins: (
    { topMm, bottomMm, innerMm, outerMm, ...gaps }: PageSpacing,
    stagesPerPage: number,
    appearance: ManuscriptAppearanceSettings,
  ): NovelFlowSettings => {
    const cell = appearance.fontSizeQ / 4;
    const paper = PaperSize.of(appearance.paperSize);
    // 決まった判型では、その行間と段間を文字サイズに比例させて使う
    const format = FixedPageFormat.of(appearance.paperSize);
    const scale = format === null ? 1 : appearance.fontSizeQ / format.fontSizeQ;
    const lineGapMm =
      lineGapOf(gaps, cell) ?? (format === null ? cell / 2 : format.page.lineGapMm * scale);
    const stageGapMm =
      gaps.stageGapMm ??
      (format === null || format.page.stageGapMm === 0 ? cell * 2 : format.page.stageGapMm * scale);
    const widthMm = paper.widthMm - innerMm - outerMm;
    const heightMm = paper.heightMm - topMm - bottomMm;
    return {
      lineLengthEm: clampCount(
        "lineLengthEm",
        wholeCount(((heightMm + stageGapMm) / stagesPerPage - stageGapMm) / cell),
      ),
      linesPerStage: clampCount(
        "linesPerStage",
        wholeCount((widthMm + lineGapMm) / (cell + lineGapMm)),
      ),
      stagesPerPage,
    };
  },
} as const;
