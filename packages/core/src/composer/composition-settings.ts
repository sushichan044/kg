import * as v from "valibot";

import { ManuscriptAppearanceSettings } from "../appearance/appearance-settings";
import { FixedPageFormat } from "../appearance/fixed-page-format";
import type { PaperSizeId } from "../appearance/paper-size-id";
import { validAdditionalSentenceEndingMarks } from "../internal/japanese-punctuation";
import { readonlyArray, readonlyObject } from "../internal/schema";
import { ManuscriptResult } from "../result/manuscript-result";
import { LineOffset } from "./line-offset";
import { ManuscriptGeometry } from "./manuscript-geometry";
import { ManuscriptOffsets } from "./manuscript-offsets";
import { NovelFlowSettings } from "./novel-flow-settings";
import { ManuscriptPageSettings } from "./page-settings";
import type { PageOverflow, PageSpacing } from "./page-settings";
import { TextFrame } from "./text-frame";

const NovelCompositionSettingsSchema = v.pipe(
  readonlyObject({
    additionalSentenceEndingMarks: v.optional(
      v.pipe(v.string(), v.check(validAdditionalSentenceEndingMarks)),
    ),
    flow: NovelFlowSettings.schema,
    offsets: ManuscriptOffsets.schema,
    appearance: ManuscriptAppearanceSettings.schema,
    page: ManuscriptPageSettings.schema,
    frames: v.optional(readonlyArray(TextFrame.schema)),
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

/**
 * 余白の内側に組めない理由。
 */
export type PageFitError =
  | (Readonly<{ kind: "PageOverflow" }> & PageOverflow)
  | Readonly<{ kind: "InvalidSettings" }>;

export const PageFitError = {
  /**
   * 書き手に見せるための文章。呼び出し側が失敗に応じて処理を分けるときは、代わりに `kind` で分岐する。
   */
  describe: (error: PageFitError): string => {
    if (error.kind === "InvalidSettings") {
      const { lineLengthEm, linesPerStage, stagesPerPage } = NovelFlowSettings.ranges;
      return (
        `この設定では組めません。字数は${lineLengthEm.min}〜${lineLengthEm.max}、` +
        `行数は${linesPerStage.min}〜${linesPerStage.max}、` +
        `段数は${stagesPerPage.min}〜${stagesPerPage.max}、行送りは文字サイズの1.5倍以上にし、` +
        "空き行は行数より少なくしてください。"
      );
    }
    const short = [
      { side: "横", mm: error.widthMm },
      { side: "縦", mm: error.heightMm },
    ]
      .filter(({ mm }) => mm > 0)
      .map(({ side, mm }) => `${side}に${Math.ceil(mm * 10) / 10}mm`)
      .join("、");
    return `本文が余白の内側に収まりません。${short}足りません。`;
  },
} as const;

function forMargins(
  spacing: PageSpacing,
  settings: NovelCompositionSettings,
): ManuscriptResult<NovelCompositionSettings, PageFitError> {
  const { page, overflow } = ManuscriptPageSettings.withinMargins(
    spacing,
    settings.flow,
    settings.appearance,
  );
  if (overflow.widthMm > 0 || overflow.heightMm > 0)
    return ManuscriptResult.fail({ kind: "PageOverflow", ...overflow });
  const placed = v.safeParse(NovelCompositionSettingsSchema, { ...settings, page });
  return placed.success
    ? ManuscriptResult.succeed(placed.output)
    : ManuscriptResult.fail({ kind: "InvalidSettings" });
}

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
   * 余白を決める。字数、行数、段数、文字サイズは変えない。
   */
  forMargins,

  /**
   * 余白を決めて、文字サイズと段数を変えずに、入るだけの字数と行数を選ぶ。
   */
  fillMargins: (
    spacing: PageSpacing,
    settings: NovelCompositionSettings,
  ): ManuscriptResult<NovelCompositionSettings, PageFitError> =>
    forMargins(spacing, {
      ...settings,
      flow: ManuscriptPageSettings.flowWithinMargins(
        spacing,
        settings.flow.stagesPerPage,
        settings.appearance,
      ),
    }),

  is: (value: unknown): value is NovelCompositionSettings =>
    v.is(NovelCompositionSettingsSchema, value),
} as const;
