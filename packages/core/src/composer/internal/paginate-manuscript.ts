import type { NovelCompositionSettings } from "../composition-settings";
import { LineOffset } from "../line-offset";

/**
 * 段に置く行。`null` はオフセットやページの余りで空ける行を表す。
 */
type LineSlot<Line> = Line | null;
export type PageSlots<Line> = ReadonlyArray<ReadonlyArray<LineSlot<Line>>>;

function* documentLines<Line>(
  content: Iterable<Line>,
  offset: LineOffset,
): Generator<LineSlot<Line>> {
  for (let index = 0; index < offset.leading; index += 1) yield null;
  yield* content;
  for (let index = 0; index < offset.trailing; index += 1) yield null;
}

/**
 * 行を順に段とページへ割り付ける。行の中身は見ない。
 */
export function paginateManuscript<Line>(
  lines: Iterable<Line>,
  settings: NovelCompositionSettings,
): Array<PageSlots<Line>> {
  const { linesPerStage, stagesPerPage } = settings.flow;
  const { stage: stageOffset, page: pageOffset } = settings.offsets;
  const usablePerStage = linesPerStage - LineOffset.total(stageOffset);
  const usablePerPage = usablePerStage * stagesPerPage;
  const pages: Array<PageSlots<Line>> = [];
  const content = documentLines(lines, settings.offsets.document);
  let next = content.next();

  while (next.done !== true || pages.length === 0) {
    const stages: Array<Array<LineSlot<Line>>> = [];
    for (let stageIndex = 0; stageIndex < stagesPerPage; stageIndex += 1) {
      const slots: Array<LineSlot<Line>> = [];
      for (let position = 0; position < linesPerStage; position += 1) {
        const usableIndex = stageIndex * usablePerStage + position - stageOffset.leading;
        const withinStage =
          position >= stageOffset.leading && position < linesPerStage - stageOffset.trailing;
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
