import * as v from "valibot";

import { ManuscriptAppearanceSettings } from "../appearance/appearance-settings";
import { FixedPageFormat } from "../appearance/fixed-page-format";
import type { PaperSizeId } from "../appearance/paper-size-id";
import { validAdditionalSentenceEndingMarks } from "../internal/japanese-punctuation";
import { readonlyObject } from "../internal/schema";
import { LineOffset } from "./line-offset";
import { ManuscriptGeometry } from "./manuscript-geometry";
import { ManuscriptOffsets } from "./manuscript-offsets";
import { NovelFlowSettings } from "./novel-flow-settings";
import { ManuscriptPageSettings } from "./page-settings";
import type { PageMargins } from "./page-settings";

const NovelCompositionSettingsSchema = v.pipe(
  readonlyObject({
    additionalSentenceEndingMarks: v.optional(
      v.pipe(v.string(), v.check(validAdditionalSentenceEndingMarks)),
    ),
    flow: NovelFlowSettings.schema,
    offsets: ManuscriptOffsets.schema,
    appearance: ManuscriptAppearanceSettings.schema,
    page: ManuscriptPageSettings.schema,
  }),
  v.check(
    ({ flow, offsets }) =>
      LineOffset.total(offsets.stage) <= ManuscriptOffsets.maxStageTotal(flow) &&
      LineOffset.total(offsets.page) <= ManuscriptOffsets.maxPageTotal(flow, offsets.stage),
    "page or stage offsets leave no usable novel lines",
  ),
  v.check(({ flow, appearance, page }) => {
    const geometry = ManuscriptGeometry.of(flow, appearance, page);
    return (
      Math.abs(geometry.contentHeightMm + page.topMm + page.bottomMm - geometry.paperHeightMm) <=
        1e-6 &&
      Math.abs(geometry.contentWidthMm + page.innerMm + page.outerMm - geometry.paperWidthMm) <=
        1e-6
    );
  }, "text dimensions and margins must match the paper dimensions"),
  v.check(
    ({ appearance, page }) => page.lineGapMm + 1e-6 >= appearance.fontSizeQ / 8,
    "line gap must leave room for half-size annotations",
  ),
);

/**
 * 配置や物理的なサイズを変えるすべての値。拡大率や UI 上の選択はアプリ側で持つ。
 */
export type NovelCompositionSettings = v.InferOutput<typeof NovelCompositionSettingsSchema>;

export const NovelCompositionSettings = {
  schema: NovelCompositionSettingsSchema,

  defaults: {
    flow: NovelFlowSettings.defaults,
    offsets: ManuscriptOffsets.defaults,
    appearance: ManuscriptAppearanceSettings.defaults,
    page: ManuscriptPageSettings.defaults,
  } as const satisfies NovelCompositionSettings,

  /**
   * `forPaper` が、決まった `flow`、`page`、`fontSizeQ` を使う用紙サイズかどうか。
   */
  isFixedPaper: (paperSize: PaperSizeId): boolean => FixedPageFormat.of(paperSize) !== null,

  /**
   * 決まった判型の A5 判か A6 判を選ぶか、それ以外の用紙サイズに現在のグリッドを中央そろえで置く。
   */
  forPaper: (
    paperSize: PaperSizeId,
    settings: NovelCompositionSettings,
  ): NovelCompositionSettings => {
    const appearance = { ...settings.appearance, paperSize };
    const format = FixedPageFormat.of(paperSize);
    if (format !== null)
      return {
        ...settings,
        flow: format.flow,
        appearance: { ...appearance, fontSizeQ: format.fontSizeQ },
        page: format.page,
      };
    return {
      ...settings,
      appearance,
      page: ManuscriptPageSettings.centered(settings.flow, appearance),
    };
  },

  /**
   * 余白を決めて、文字サイズと段数を変えずに、入るだけの字数と行数を選ぶ。
   * 余白が広すぎて本文が入らないときは、`is` を満たさない設定になる。
   */
  forMargins: (
    margins: PageMargins,
    settings: NovelCompositionSettings,
  ): NovelCompositionSettings => ({
    ...settings,
    ...ManuscriptPageSettings.withinMargins(
      margins,
      settings.flow.stagesPerPage,
      settings.appearance,
    ),
  }),

  is: (value: unknown): value is NovelCompositionSettings =>
    v.is(NovelCompositionSettingsSchema, value),
} as const;
