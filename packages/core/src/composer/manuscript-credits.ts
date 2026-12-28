import type { NovelCompositionSettings } from "./composition-settings";
import type { TextFrame } from "./text-frame";

/**
 * 原稿の題名と著者名。空白だけの項目は、無いものとして扱う。
 */
export type ManuscriptCredits = Readonly<{ title: string; author: string }>;

// 1 項目に空ける行数。題名が折り返さなければ、2 行目は空く。
const LINES_PER_CREDIT = 2;
const TITLE_SCALE = 1.3;

function filled({ title, author }: ManuscriptCredits) {
  const entries = [
    { kind: "title", text: title.trim() },
    { kind: "author", text: author.trim() },
  ] as const;
  return entries.filter(({ text }) => text !== "");
}

export const ManuscriptCredits = {
  none: { title: "", author: "" } as const satisfies ManuscriptCredits,

  /**
   * 題名と著者名を先頭のページの枠に置き、その行を本文から空ける。
   *
   * 本文の行がずれないよう、1 項目につき 2 行を使う。原稿の先頭の空き行は、著者名と本文の間に残る。
   */
  place: (
    settings: NovelCompositionSettings,
    credits: ManuscriptCredits,
  ): NovelCompositionSettings => {
    const entries = filled(credits);
    if (entries.length === 0) return settings;
    const { flow, appearance, offsets, page } = settings;
    const cellMm = appearance.fontSizeQ / 4;
    const pitchMm = cellMm + page.lineGapMm;
    const blankLines = offsets.page.leading + offsets.stage.leading;

    const frames = entries.map(({ kind, text }, index): TextFrame => {
      const lines = kind === "title" ? LINES_PER_CREDIT : 1;
      const scale = kind === "title" ? TITLE_SCALE : 1;
      return {
        page: "first",
        text,
        // 枠の 1 行目の中心を、代わりに空ける本文の行の中心に合わせる
        rightMm: (blankLines + index * LINES_PER_CREDIT) * pitchMm - (cellMm * (scale - 1)) / 2,
        topMm: 0,
        widthMm: (lines - 1) * pitchMm + cellMm * scale,
        heightMm: flow.lineLengthEm * cellMm,
        fontSizeQ: appearance.fontSizeQ * scale,
        linePitchQ: pitchMm * 4,
        align: kind === "title" ? "start" : "end",
      };
    });
    const leading = offsets.document.leading + entries.length * LINES_PER_CREDIT;
    return {
      ...settings,
      offsets: { ...offsets, document: { ...offsets.document, leading } },
      frames: [...(settings.frames ?? []), ...frames],
    };
  },
} as const;
