import { prepareManuscriptForFont } from "../../appearance/font-preparation";
import type { NovelCompositionSettings } from "../../composer/composition-settings";
import { assembledOf } from "../../composer/internal/assemble-layout";
import { PlacedParagraph } from "../../composer/internal/composed-paragraph";
import { LineOffset } from "../../composer/line-offset";
import { ManuscriptGeometry } from "../../composer/manuscript-geometry";
import { ManuscriptOffsets } from "../../composer/manuscript-offsets";
import type { createNovelComposer } from "../../composer/novel-composer";
import type { NovelLine } from "../../composer/novel-line";
import { parseManuscript } from "../../parser/parse-manuscript";
import type { ComposedOpening, ComposedOpeningLine } from "../composed-book";
import type { OpeningLine } from "../opening-line";

type NovelComposer = ReturnType<typeof createNovelComposer>;

// 折り返した題は、項目どうしより詰めて 1 つのまとまりに見せる
const FOLDED_GAP_EM = 0.5;
const ITEM_GAP_EM = 1;
// 書き出しの前後を合わせて、本文とのあいだに少なくともこれだけ空ける
const SECTION_SPACE_EM = 2;
const FOLDED_INDENT_EM = 1;

/**
 * 題も原稿と同じ規則で組む。文字の大きさは、組んだ行を拡大して表す。
 */
function linesOf(
  text: string,
  lineLengthEm: number,
  composer: NovelComposer,
  settings: NovelCompositionSettings,
): readonly NovelLine[] | undefined {
  const parsed = parseManuscript(text);
  if (!parsed.ok) return undefined;
  const { parsed: prepared } = prepareManuscriptForFont(
    parsed.value,
    settings.appearance.fontPreset,
  );
  const composed = composer.compose(prepared, {
    ...settings,
    flow: { ...settings.flow, lineLengthEm },
    offsets: ManuscriptOffsets.defaults,
  });
  if (!composed.ok) return undefined;
  return assembledOf(composed.value)?.paragraphs.flatMap(PlacedParagraph.lines);
}

type StackedLines = Readonly<{ lines: readonly ComposedOpeningLine[]; sizeEm: number }>;

/**
 * 項目を右から順に並べる。`blockOffsetEm` は、最初の行の右端を 0 とする。
 */
function stack(
  openingLines: readonly OpeningLine[],
  fullLengthEm: number,
  composer: NovelComposer,
  settings: NovelCompositionSettings,
): StackedLines | undefined {
  const lines: ComposedOpeningLine[] = [];
  let sizeEm = 0;
  for (const [position, { text, scale = 1, align = "start" }] of openingLines.entries()) {
    const lineLengthEm = Math.max(1, Math.floor(fullLengthEm / scale));
    const whole = linesOf(text, lineLengthEm, composer, settings);
    // 折り返すときは、2 行目からの字下げの分だけ短く組み直す
    const indented = align === "start" && (whole?.length ?? 0) > 1;
    const composed = indented
      ? linesOf(text, Math.max(1, lineLengthEm - FOLDED_INDENT_EM), composer, settings)
      : whole;
    if (composed === undefined) return undefined;
    if (position > 0) sizeEm += ITEM_GAP_EM;
    for (const [index, line] of composed.entries()) {
      if (index > 0) sizeEm += FOLDED_GAP_EM * scale;
      const slackEm = Math.max(0, fullLengthEm - line.inlineSizeEm * scale);
      const inlineOffsetEm = {
        start: indented && index > 0 ? FOLDED_INDENT_EM * scale : 0,
        center: slackEm / 2,
        end: slackEm,
      }[align];
      lines.push({ line, scale, inlineOffsetEm, blockOffsetEm: sizeEm });
      sizeEm += scale;
    }
  }
  return { lines, sizeEm };
}

/**
 * 題や著者名を、すべての段を貫く長さで組む。1 ページに収まらなければ `undefined` を返す。
 *
 * 書き出しは本文の行の整数倍を占め、その中央に置く。扉ではページの全体を占める。
 */
export function composeOpening(
  openingLines: readonly OpeningLine[],
  kind: "section" | "title-page",
  composer: NovelComposer,
  settings: NovelCompositionSettings,
): ComposedOpening | undefined {
  const { flow, appearance, page, offsets } = settings;
  const { cellSizeMm, lineGapMm, contentHeightMm } = ManuscriptGeometry.of(flow, appearance, page);
  const gapEm = lineGapMm / cellSizeMm;
  const pitchEm = 1 + gapEm;
  const stacked = stack(openingLines, contentHeightMm / cellSizeMm, composer, settings);
  if (stacked === undefined) return undefined;

  const isTitlePage = kind === "title-page";
  const start = isTitlePage ? 0 : offsets.stage.leading;
  const available = isTitlePage
    ? flow.linesPerStage
    : flow.linesPerStage - LineOffset.total(offsets.stage);
  const count = isTitlePage
    ? available
    : Math.min(available, Math.ceil((stacked.sizeEm + SECTION_SPACE_EM) / pitchEm));
  const reservedEm = count * pitchEm - gapEm;
  if (stacked.sizeEm > reservedEm) return undefined;

  const blockStartEm = start * pitchEm + (reservedEm - stacked.sizeEm) / 2;
  return {
    reserved: { start, end: start + count },
    lines: stacked.lines.map(({ line, scale, inlineOffsetEm, blockOffsetEm }) => ({
      line,
      scale,
      inlineOffsetEm,
      blockOffsetEm: blockStartEm + blockOffsetEm,
    })),
  };
}
