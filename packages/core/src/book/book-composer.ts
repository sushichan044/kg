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

type BookPartOptions = Readonly<{
  opening: readonly OpeningLine[];
  settings: NovelCompositionSettings;
}>;

type PartOf<TKind extends ComposedBookPart["kind"]> = ManuscriptResult<
  Extract<ComposedBookPart, { kind: TKind }>,
  ComposeBookError
>;

/**
 * 本を部分ごとに組むコンポーザー。直前に組んだ原稿を、部分の位置（`part`）ごとに 1 つずつ覚える。
 */
export type BookComposer = Readonly<{
  composeTitlePage: (part: number, options: BookPartOptions) => PartOf<"title-page">;
  composeSection: (
    part: number,
    manuscript: ParsedManuscript,
    options: BookPartOptions,
  ) => PartOf<"section">;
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
    composeTitlePage: (part, { opening, settings }) => {
      const composed = composeOpening(opening, "title-page", openingComposer, settings);
      return composed === undefined
        ? ManuscriptResult.fail({ kind: "OpeningTooLong", part })
        : ManuscriptResult.succeed({ kind: "title-page", opening: composed });
    },

    composeSection: (part, manuscript, { opening: openingLines, settings }) => {
      const opening =
        openingLines.length === 0
          ? null
          : composeOpening(openingLines, "section", openingComposer, settings);
      if (opening === undefined) return ManuscriptResult.fail({ kind: "OpeningTooLong", part });

      const compose = (sections[part] ??= createSectionComposer(measurer));
      const reservedLines = opening === null ? 0 : opening.reserved.end - opening.reserved.start;
      const composed = compose(manuscript, settings, reservedLines);
      return composed.ok
        ? ManuscriptResult.succeed(
            { kind: "section", composed: composed.value, opening },
            composed.warnings,
          )
        : ManuscriptResult.fail({ kind: "PartFailed", part, error: composed.error });
    },
  };
}
