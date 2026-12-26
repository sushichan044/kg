import type { NovelCompositionSettings } from "../composition-settings";
import { TextFrame } from "../text-frame";

/**
 * 段落の改行と配置を決める設定。ページ割りだけを変える設定は含まない。
 *
 * 原稿の段落はどれも同じ値を使い、枠の段落は枠ごとの値を使う。
 */
export type LineSettings = Readonly<{
  lineLengthEm: number;
  fontPreset: NovelCompositionSettings["appearance"]["fontPreset"];
  fontSizeQ: number;
  additionalSentenceEndingMarks: string;
}>;

export const LineSettings = {
  of: ({
    flow,
    appearance,
    additionalSentenceEndingMarks = "",
  }: NovelCompositionSettings): LineSettings => ({
    lineLengthEm: flow.lineLengthEm,
    fontPreset: appearance.fontPreset,
    fontSizeQ: appearance.fontSizeQ,
    additionalSentenceEndingMarks,
  }),

  /**
   * 本文とは別の枠の中の行。書体と文末記号は本文にそろえる。
   */
  forFrame: (frame: TextFrame, settings: NovelCompositionSettings): LineSettings => ({
    ...LineSettings.of(settings),
    lineLengthEm: TextFrame.lineLengthEm(frame),
    fontSizeQ: frame.fontSizeQ,
  }),

  keyOf: ({
    lineLengthEm,
    fontPreset,
    fontSizeQ,
    additionalSentenceEndingMarks,
  }: LineSettings): string =>
    JSON.stringify([lineLengthEm, fontPreset, fontSizeQ, additionalSentenceEndingMarks]),
} as const;
