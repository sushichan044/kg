import { NamespacedId } from "../namespaced-id";
import type { ManuscriptAnnotation } from "../parser/annotation/manuscript-annotation";
import type { ParsedManuscript } from "../parser/parsed-manuscript";
import type { ManuscriptRange } from "../range/manuscript-range";
import { ManuscriptResult } from "../result/manuscript-result";
import type { Rejection } from "../result/rejection";
import type { ComposedManuscript } from "./composed-manuscript";
import { NovelCompositionSettings } from "./composition-settings";
import { assembleLayout } from "./internal/assemble-layout";
import type { AssembledLayout } from "./internal/assemble-layout";
import { composeParagraph } from "./internal/compose-paragraph";
import { PlacedParagraph } from "./internal/composed-paragraph";
import type { ComposedParagraph } from "./internal/composed-paragraph";
import { measureParagraph } from "./internal/measure-paragraph";
import { MeasurementSession } from "./internal/measurement-session";
import { NovelSourceContract } from "./internal/novel-source-contract";
import { ParagraphSource } from "./internal/paragraph-source";
import type { ManuscriptComposer } from "./manuscript-composer";
import type { NovelLayout } from "./novel-layout";
import { NovelLayout as NovelLayoutContract } from "./novel-layout";
import type { RunMeasurer } from "./run-measurer";
import { logicalRunMeasurer } from "./run-measurer";

const COMPOSER_ID = NamespacedId.of("kg/novel");

export type NovelComposedManuscript = ComposedManuscript<NovelCompositionSettings, NovelLayout>;

type Composition = Readonly<{
  settings: NovelCompositionSettings;
  measurements: MeasurementSession;
  paragraphs: ReadonlyMap<string, ComposedParagraph>;
  assembled: AssembledLayout;
}>;

/**
 * 段落の改行と配置を決める設定。ページ割りだけを変える設定は含まない。
 */
function sameLineSettings(
  left: NovelCompositionSettings,
  right: NovelCompositionSettings,
): boolean {
  return (
    left.flow.lineLengthEm === right.flow.lineLengthEm &&
    left.appearance.fontPreset === right.appearance.fontPreset &&
    left.appearance.fontSizeQ === right.appearance.fontSizeQ &&
    (left.additionalSentenceEndingMarks ?? "") === (right.additionalSentenceEndingMarks ?? "")
  );
}

function composeIsolated(
  source: ParagraphSource,
  displayText: string,
  measurements: MeasurementSession,
  settings: NovelCompositionSettings,
): ManuscriptResult<ComposedParagraph, Rejection> {
  const isolated = ParagraphSource.isolate(source, displayText);
  const measured = measureParagraph(
    isolated.graphemes,
    isolated.annotations,
    measurements,
    settings.additionalSentenceEndingMarks ?? "",
  );
  if (measured === undefined)
    return ManuscriptResult.fail({
      reason: "run measurer returned invalid metrics or cluster mappings",
    });
  const lines = composeParagraph(measured, isolated.annotations, settings.flow.lineLengthEm);
  if (!lines.ok) return lines;
  const contained = isolated.annotations.filter(({ range }) =>
    withinParagraph(range, isolated.graphemes.length),
  );
  return NovelSourceContract.matches({ ...isolated, annotations: contained }, lines.value)
    ? ManuscriptResult.succeed({ lineCount: lines.value.length, lines: lines.value })
    : ManuscriptResult.fail(SOURCE_LOST);
}

const SOURCE_LOST: Rejection = {
  reason: "composition did not preserve source members or ruby readings",
};

function withinParagraph({ graphemes }: ManuscriptRange, length: number): boolean {
  return graphemes.start >= 0 && graphemes.end <= length;
}

/**
 * 段落をまたぐルビと、どの段落にもかからないルビ。段落ごとには確かめられない。
 */
function splitRubies(
  manuscript: ParsedManuscript,
  sources: readonly ParagraphSource[],
): ManuscriptAnnotation[] {
  const contained = new Set<ManuscriptAnnotation>();
  for (const { origin, graphemes, annotations } of sources)
    for (const annotation of annotations) {
      const { start, end } = annotation.range.graphemes;
      if (start >= origin.graphemes && end <= origin.graphemes + graphemes.length)
        contained.add(annotation);
    }
  return manuscript.annotations.filter(
    (annotation) => annotation.kind === "ruby" && !contained.has(annotation),
  );
}

/**
 * 直前の組版を覚えておき、文字も注釈も変わらない段落の行を使い回す。
 * 段落の行は、その段落と行の設定と測定器だけで決まる（ADR 0008）。
 */
function createCompose(provider: RunMeasurer) {
  let previous: Composition | undefined;

  return (
    manuscript: ParsedManuscript,
    settings: NovelCompositionSettings,
  ): ManuscriptResult<NovelLayout, Rejection> => {
    const reusable =
      previous !== undefined && sameLineSettings(previous.settings, settings)
        ? previous
        : undefined;
    const measurements = reusable?.measurements ?? MeasurementSession.create(provider, settings);
    const sources = ParagraphSource.collect(manuscript);
    const paragraphs = new Map<string, ComposedParagraph>();
    const placed: PlacedParagraph[] = [];
    let characters = 0;
    for (const source of sources) {
      let paragraph = paragraphs.get(source.key) ?? reusable?.paragraphs.get(source.key);
      if (paragraph === undefined) {
        const composed = composeIsolated(source, manuscript.displayText, measurements, settings);
        if (!composed.ok) return composed;
        paragraph = composed.value;
      }
      paragraphs.set(source.key, paragraph);
      placed.push({ paragraph, origin: source.origin });
      characters += source.graphemes.length;
    }
    const split = splitRubies(manuscript, sources);
    if (
      split.length > 0 &&
      !NovelSourceContract.preservesReadings(split, placed.flatMap(PlacedParagraph.lines))
    )
      return ManuscriptResult.fail(SOURCE_LOST);

    const assembled = assembleLayout(placed, characters, settings, reusable?.assembled);
    previous = { settings, measurements, paragraphs, assembled };
    return ManuscriptResult.succeed(assembled.layout);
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
