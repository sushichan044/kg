import { NamespacedId } from "../namespaced-id";
import type { ParsedGrapheme } from "../parser/parsed-grapheme";
import type { ParsedManuscript } from "../parser/parsed-manuscript";
import { ManuscriptResult } from "../result/manuscript-result";
import type { ComposedManuscript } from "./composed-manuscript";
import { NovelCompositionSettings } from "./composition-settings";
import { composeParagraph } from "./internal/compose-paragraph";
import { measureParagraph } from "./internal/measure-paragraph";
import { MeasurementSession } from "./internal/measurement-session";
import { NovelSourceContract } from "./internal/novel-source-contract";
import { paginateManuscript } from "./internal/paginate-manuscript";
import type { ManuscriptComposer } from "./manuscript-composer";
import { ManuscriptGeometry } from "./manuscript-geometry";
import type { NovelLayout } from "./novel-layout";
import { NovelLayout as NovelLayoutContract } from "./novel-layout";
import type { NovelLine } from "./novel-line";
import type { RunMeasurer } from "./run-measurer";
import { logicalRunMeasurer } from "./run-measurer";

const COMPOSER_ID = NamespacedId.of("kg/novel");

export type NovelComposedManuscript = ComposedManuscript<NovelCompositionSettings, NovelLayout>;

function sourceParagraphs(graphemes: readonly ParsedGrapheme[]): ParsedGrapheme[][] {
  const lines: ParsedGrapheme[][] = [[]];
  let endedWithLineBreak = false;

  for (const grapheme of graphemes) {
    if (grapheme.value === "\n" || grapheme.value === "\r" || grapheme.value === "\r\n") {
      lines.push([]);
      endedWithLineBreak = true;
      continue;
    }
    lines.at(-1)?.push(grapheme);
    endedWithLineBreak = false;
  }

  if (lines.length > 1 && endedWithLineBreak) lines.pop();
  return lines;
}

function createCompose(provider: RunMeasurer) {
  return (
    manuscript: ParsedManuscript,
    settings: NovelCompositionSettings,
  ): ManuscriptResult<NovelLayout, { reason: string }> => {
    const measurements = MeasurementSession.create(provider, settings);
    const paragraphs = sourceParagraphs(manuscript.graphemes);
    const measured = paragraphs.map((line) =>
      measureParagraph(
        line,
        manuscript.annotations,
        measurements,
        settings.additionalSentenceEndingMarks ?? "",
      ),
    );
    if (measured.some((line) => line === undefined)) {
      return ManuscriptResult.fail({
        reason: "run measurer returned invalid metrics or cluster mappings",
      });
    }

    const composedParagraphs: NovelLine[][] = [];
    for (const line of measured) {
      if (line === undefined) continue;
      const composed = composeParagraph(line, manuscript.annotations, settings.flow.lineLengthEm);
      if (!composed.ok) return composed;
      composedParagraphs.push(composed.value);
    }
    if (!NovelSourceContract.matches(manuscript, composedParagraphs.flat())) {
      return ManuscriptResult.fail({
        reason: "composition did not preserve source members or ruby readings",
      });
    }
    const pages = paginateManuscript(composedParagraphs, settings);

    return ManuscriptResult.succeed({
      pages,
      geometry: ManuscriptGeometry.of(settings.flow, settings.appearance, settings.page),
      stats: {
        chars: paragraphs.reduce((total, line) => total + line.length, 0),
        sourceLines: paragraphs.length,
        pages: pages.length,
      },
    });
  };
}

export function createNovelComposer(
  options: Readonly<{ measurer: RunMeasurer }>,
): ManuscriptComposer<NovelCompositionSettings, NovelLayout> {
  return {
    id: COMPOSER_ID,
    settingsSchema: NovelCompositionSettings.schema,
    layoutSchema: NovelLayoutContract.schema,
    compose: createCompose(options.measurer),
  };
}

export const novelComposer = createNovelComposer({ measurer: logicalRunMeasurer });
