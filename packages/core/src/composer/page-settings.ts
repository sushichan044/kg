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
 * 仕上がりの端から測った四方の余白
 */
export type PageMargins = Pick<
  ManuscriptPageSettings,
  "topMm" | "bottomMm" | "innerMm" | "outerMm"
>;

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
   * 余白の内側に、文字サイズと段数を変えずに入るだけの字数と行数を置く
   *
   * 端数は行間と段間に配り、四方の余白を指定どおりにする。1 段組みでは縦の端数を配る先が無いので、
   * 地の余白が 1 字分に満たない範囲で広くなる
   */
  withinMargins: (
    { topMm, bottomMm, innerMm, outerMm }: PageMargins,
    stagesPerPage: number,
    appearance: ManuscriptAppearanceSettings,
  ): Readonly<{ flow: NovelFlowSettings; page: ManuscriptPageSettings }> => {
    const cell = appearance.fontSizeQ / 4;
    const paper = PaperSize.of(appearance.paperSize);
    const widthMm = paper.widthMm - innerMm - outerMm;
    const heightMm = paper.heightMm - topMm - bottomMm;
    // 決まった判型では、その行間と段間を文字サイズに比例させて使う
    const format = FixedPageFormat.of(appearance.paperSize);
    const scale = format === null ? 1 : appearance.fontSizeQ / format.fontSizeQ;
    const lineGapMm = format === null ? cell / 2 : format.page.lineGapMm * scale;
    const stageGapMm =
      format === null || format.page.stageGapMm === 0 ? cell * 2 : format.page.stageGapMm * scale;

    const linesPerStage = clampCount(
      "linesPerStage",
      wholeCount((widthMm + lineGapMm) / (cell + lineGapMm)),
    );
    const lineLengthEm = clampCount(
      "lineLengthEm",
      wholeCount(((heightMm + stageGapMm) / stagesPerPage - stageGapMm) / cell),
    );
    const slackMm = heightMm - stagesPerPage * lineLengthEm * cell;
    return {
      flow: { lineLengthEm, linesPerStage, stagesPerPage },
      page: {
        topMm,
        innerMm,
        outerMm,
        lineGapMm: (widthMm - linesPerStage * cell) / (linesPerStage - 1),
        ...(stagesPerPage === 1
          ? { stageGapMm: 0, bottomMm: bottomMm + slackMm }
          : { stageGapMm: slackMm / (stagesPerPage - 1), bottomMm }),
      },
    };
  },
} as const;
