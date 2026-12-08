import type { NovelCompositionSettings } from "../composition-settings";
import { LineOffset } from "../line-offset";
import { NovelLine } from "../novel-line";
import { NovelPage } from "../novel-page";
import { NovelStage } from "../novel-stage";

function* documentLines(
  paragraphs: ReadonlyArray<readonly NovelLine[]>,
  offset: LineOffset,
): Generator<NovelLine> {
  for (let index = 0; index < offset.leading; index += 1) yield NovelLine.padding();
  for (const paragraph of paragraphs) yield* paragraph;
  for (let index = 0; index < offset.trailing; index += 1) yield NovelLine.padding();
}

export function paginateManuscript(
  paragraphs: ReadonlyArray<readonly NovelLine[]>,
  settings: NovelCompositionSettings,
): NovelPage[] {
  const { linesPerStage, stagesPerPage } = settings.flow;
  const { stage: stageOffset, page: pageOffset } = settings.offsets;
  const usablePerStage = linesPerStage - LineOffset.total(stageOffset);
  const usablePerPage = usablePerStage * stagesPerPage;
  const pages: NovelPage[] = [];
  const content = documentLines(paragraphs, settings.offsets.document);
  let next = content.next();

  while (!next.done || pages.length === 0) {
    const stages: NovelStage[] = [];
    for (let stageIndex = 0; stageIndex < stagesPerPage; stageIndex += 1) {
      const lines: NovelLine[] = [];
      for (let position = 0; position < linesPerStage; position += 1) {
        const usableIndex = stageIndex * usablePerStage + position - stageOffset.leading;
        const withinStage =
          position >= stageOffset.leading && position < linesPerStage - stageOffset.trailing;
        const withinPage =
          usableIndex >= pageOffset.leading && usableIndex < usablePerPage - pageOffset.trailing;

        if (!withinStage || !withinPage || next.done) {
          lines.push(NovelLine.padding());
          continue;
        }
        lines.push(next.value);
        next = content.next();
      }
      stages.push(NovelStage.of(lines));
    }
    pages.push(NovelPage.of(stages));
  }

  return pages;
}
