import type { NovelCompositionSettings } from "../composition-settings";

/**
 * 段落の改行と配置を決める設定。ページ割りだけを変える設定は含まない。
 *
 * いまは原稿のすべての段落が同じ値を使う。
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

  keyOf: ({
    lineLengthEm,
    fontPreset,
    fontSizeQ,
    additionalSentenceEndingMarks,
  }: LineSettings): string =>
    JSON.stringify([lineLengthEm, fontPreset, fontSizeQ, additionalSentenceEndingMarks]),
} as const;
