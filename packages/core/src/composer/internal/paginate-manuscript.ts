import type { NovelCompositionSettings } from "../composition-settings";
import { LineOffset } from "../line-offset";
import type { PlacedLine, PlacedParagraph } from "./composed-paragraph";

/**
 * 段に置く行。`null` はオフセットやページの余りで空ける行を表す。
 */
type LineSlot = PlacedLine | null;
export type PageSlots = ReadonlyArray<readonly LineSlot[]>;

function* documentSlots(
  paragraphs: readonly PlacedParagraph[],
  offset: LineOffset,
): Generator<LineSlot> {
  for (let index = 0; index < offset.leading; index += 1) yield null;
  for (const placed of paragraphs)
    for (let index = 0; index < placed.paragraph.lineCount; index += 1) yield { placed, index };
  for (let index = 0; index < offset.trailing; index += 1) yield null;
}

/**
 * 段落を順に段とページへ割り付ける。使うのは段落の行数だけで、行の中身は見ない。
 *
 * `openingLines` は、段抜きの書き出しのために、最初のページのどの段でも先頭に空ける行の数。
 */
export function paginateManuscript(
  paragraphs: readonly PlacedParagraph[],
  settings: NovelCompositionSettings,
  openingLines: number,
): PageSlots[] {
  const { linesPerStage, stagesPerPage } = settings.flow;
  const { stage: stageOffset, page: pageOffset } = settings.offsets;
  const usablePerStage = linesPerStage - LineOffset.total(stageOffset);
  const usablePerPage = usablePerStage * stagesPerPage;
  const pages: PageSlots[] = [];
  const content = documentSlots(paragraphs, settings.offsets.document);
  let next = content.next();

  while (next.done !== true || pages.length === 0) {
    const stages: LineSlot[][] = [];
    const leading = stageOffset.leading + (pages.length === 0 ? openingLines : 0);
    for (let stageIndex = 0; stageIndex < stagesPerPage; stageIndex += 1) {
      const slots: LineSlot[] = [];
      for (let position = 0; position < linesPerStage; position += 1) {
        const usableIndex = stageIndex * usablePerStage + position - stageOffset.leading;
        const withinStage = position >= leading && position < linesPerStage - stageOffset.trailing;
        const withinPage =
          usableIndex >= pageOffset.leading && usableIndex < usablePerPage - pageOffset.trailing;

        if (!withinStage || !withinPage || next.done === true) {
          slots.push(null);
          continue;
        }
        slots.push(next.value);
        next = content.next();
      }
      stages.push(slots);
    }
    pages.push(stages);
  }

  return pages;
}
