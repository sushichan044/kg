import type { NovelComposedManuscript } from "@sushichan044/kg-core";

/**
 * 原稿の中の 1 か所 offset は source の中での位置
 */
export type SourcePosition = Readonly<{ source: string; offset: number }>;

/**
 * 紙の左上を基準にした、ミリメートルでの位置
 */
export type PagePoint = Readonly<{ pageIndex: number; xMm: number; yMm: number }>;

/**
 * 改行を LF にそろえた原稿の位置を、元の改行のままの原稿の位置に直す
 */
function denormalize(source: string, offset: number): number {
  let original = offset;
  for (const { index } of source.matchAll(/\r\n/gu)) {
    if (index >= original) break;
    original += 1;
  }
  return original;
}

/**
 * 原稿の位置が、組版結果のどこに置かれたかを返す
 * 組版結果が別の本文のものなら null を返す
 *
 * まだ描いていないページの位置も要るので、要素を測らず、組版結果から計算する
 */
export function locateSource(
  { parsed, layout }: NovelComposedManuscript,
  position: SourcePosition,
  pageSide: (pageIndex: number) => "left" | "right",
): PagePoint | null {
  if (parsed.source.replaceAll(/\r\n?/gu, "\n") !== position.source) return null;
  const offset = denormalize(parsed.source, position.offset);

  const lines = layout.pages.flatMap(({ stages }, pageIndex) =>
    stages.flatMap((stage, stageIndex) =>
      stage.lines.flatMap((line, lineIndex) =>
        line.padding === true
          ? []
          : [{ line, pageIndex, stageIndex, linesAfter: stage.lines.length - 1 - lineIndex }],
      ),
    ),
  );
  let index = lines.findLastIndex(
    ({ line }) => line.range !== null && line.range.source.start <= offset,
  );
  // 空行は範囲を持たないので、直前の本文から改行を数えてたどる
  const textEnd = lines[index]?.line.range?.source.end ?? 0;
  const breaks = parsed.source.slice(textEnd, offset).match(/\r\n?|\n/gu)?.length ?? 0;
  const blank = index === -1 ? breaks : index + breaks;
  if (index === -1) index = 0;
  while (index < blank && lines[index + 1]?.line.range === null) index += 1;

  const found = lines[index];
  if (found === undefined) return null;
  const { line, pageIndex, stageIndex, linesAfter } = found;
  const { cellSizeMm, lineGapMm, stageGapMm, topMm, innerMm, outerMm, contentHeightMm } =
    layout.geometry;
  const stageCount = layout.pages[pageIndex]?.stages.length ?? 1;
  const stageHeightMm = (contentHeightMm - (stageCount - 1) * stageGapMm) / stageCount;
  // 行の中では、字数の割合で近似する 記法の文字は紙に出ないので、正確な位置とは少しずれる
  const progress =
    line.range === null
      ? 0
      : Math.min(
          1,
          (offset - line.range.source.start) / (line.range.source.end - line.range.source.start),
        );
  return {
    pageIndex,
    xMm:
      (pageSide(pageIndex) === "right" ? innerMm : outerMm) +
      linesAfter * (cellSizeMm + lineGapMm) +
      cellSizeMm / 2,
    yMm:
      topMm + stageIndex * (stageHeightMm + stageGapMm) + progress * line.inlineSizeEm * cellSizeMm,
  };
}
