import type { ComposeError } from "../composer/compose-error";
import { composeManuscript } from "../composer/compose-manuscript";
import type { NovelCompositionSettings } from "../composer/composition-settings";
import { assembledOf, assembleLayout } from "../composer/internal/assemble-layout";
import type { AssembledLayout } from "../composer/internal/assemble-layout";
import { createNovelComposer } from "../composer/novel-composer";
import type { NovelComposedManuscript } from "../composer/novel-composer";
import type { RunMeasurer } from "../composer/run-measurer";
import type { ParsedManuscript } from "../parser/parsed-manuscript";
import { ManuscriptResult } from "../result/manuscript-result";
import type { ComposeBookError } from "./compose-book-error";
import type { ComposedBookPart } from "./composed-book";
import { composeOpening } from "./internal/compose-opening";
import type { OpeningLine } from "./opening-line";

export type BookPartSource =
  | Readonly<{ kind: "title-page" }>
  | Readonly<{ kind: "section"; manuscript: ParsedManuscript }>;

type BookPartOptions = Readonly<{
  opening: readonly OpeningLine[];
  settings: NovelCompositionSettings;
}>;

/**
 * 本を部分ごとに組むコンポーザー。直前に組んだ原稿を、部分の位置ごとに 1 つずつ覚える。
 */
export type BookComposer = Readonly<{
  composePart: (
    index: number,
    source: BookPartSource,
    options: BookPartOptions,
  ) => ManuscriptResult<ComposedBookPart, ComposeBookError>;
}>;

type SectionComposer = (
  manuscript: ParsedManuscript,
  settings: NovelCompositionSettings,
  openingLines: number,
) => ManuscriptResult<NovelComposedManuscript, ComposeError>;

function createSectionComposer(measurer: RunMeasurer): SectionComposer {
  const composer = createNovelComposer({ measurer });
  let previous: AssembledLayout | undefined;

  return (manuscript, settings, openingLines) => {
    const result = composeManuscript(manuscript, { composer, settings });
    if (!result.ok || openingLines === 0) return result;
    const body = assembledOf(result.value.layout);
    if (body === undefined) throw new Error("The built-in composer did not record its layout");
    previous = assembleLayout(
      body.paragraphs,
      result.value.layout.stats.chars,
      settings,
      previous,
      openingLines,
    );
    return ManuscriptResult.succeed({ ...result.value, layout: previous.layout }, result.warnings);
  };
}

export function createBookComposer({
  measurer,
}: Readonly<{ measurer: RunMeasurer }>): BookComposer {
  const sections: SectionComposer[] = [];
  // 題は短く、組み直しても軽いので、すべての部分で共有する
  const openingComposer = createNovelComposer({ measurer });

  return {
    composePart: (index, source, { opening, settings }) => {
      const composedOpening =
        opening.length === 0
          ? null
          : composeOpening(opening, source.kind, openingComposer, settings);
      if (composedOpening === undefined)
        return ManuscriptResult.fail({ kind: "OpeningTooLong", part: index });
      if (source.kind === "title-page")
        return ManuscriptResult.succeed({
          kind: source.kind,
          opening: composedOpening ?? { reserved: { start: 0, end: 0 }, lines: [] },
        });

      const compose = (sections[index] ??= createSectionComposer(measurer));
      const reserved = composedOpening?.reserved ?? { start: 0, end: 0 };
      const composed = compose(source.manuscript, settings, reserved.end - reserved.start);
      return composed.ok
        ? ManuscriptResult.succeed(
            { kind: source.kind, composed: composed.value, opening: composedOpening },
            composed.warnings,
          )
        : ManuscriptResult.fail({ kind: "PartFailed", part: index, error: composed.error });
    },
  };
}
