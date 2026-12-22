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
import { LineSettings } from "./internal/line-settings";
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
  measurements: ReadonlyMap<string, MeasurementSession>;
  paragraphs: ReadonlyMap<string, ComposedParagraph>;
  assembled: AssembledLayout;
}>;

/**
 * 書体と文字サイズごとの測定結果。直前の組版で使ったものだけを引き継ぐ。
 */
function measurementsFor(
  provider: RunMeasurer,
  previous: ReadonlyMap<string, MeasurementSession> | undefined,
) {
  const used = new Map<string, MeasurementSession>();
  return {
    used,
    of: ({ fontPreset, fontSizeQ }: LineSettings): MeasurementSession => {
      const key = `${fontPreset}:${fontSizeQ}`;
      const session =
        used.get(key) ??
        previous?.get(key) ??
        MeasurementSession.create(provider, { fontPreset, fontSizeQ });
      used.set(key, session);
      return session;
    },
  };
}

function composeIsolated(
  source: ParagraphSource,
  displayText: string,
  measurements: MeasurementSession,
): ManuscriptResult<ComposedParagraph, Rejection> {
  const { lineLengthEm, additionalSentenceEndingMarks } = source.lineSettings;
  const isolated = ParagraphSource.isolate(source, displayText);
  const measured = measureParagraph(
    isolated.graphemes,
    isolated.annotations,
    measurements,
    additionalSentenceEndingMarks,
  );
  if (measured === undefined)
    return ManuscriptResult.fail({
      reason: "run measurer returned invalid metrics or cluster mappings",
    });
  const lines = composeParagraph(measured, isolated.annotations, lineLengthEm);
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
    const measurements = measurementsFor(provider, previous?.measurements);
    const sources = ParagraphSource.collect(manuscript, LineSettings.of(settings));
    const paragraphs = new Map<string, ComposedParagraph>();
    const placed: PlacedParagraph[] = [];
    let characters = 0;
    for (const source of sources) {
      let paragraph = paragraphs.get(source.key) ?? previous?.paragraphs.get(source.key);
      if (paragraph === undefined) {
        const composed = composeIsolated(
          source,
          manuscript.displayText,
          measurements.of(source.lineSettings),
        );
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

    const assembled = assembleLayout(placed, characters, settings, previous?.assembled);
    previous = { measurements: measurements.used, paragraphs, assembled };
    return ManuscriptResult.succeed(assembled.layout);
  };
}

/**
 * 小説の組版をするコンポーザー。
 *
 * 編集のたびに変わった段落だけを組み直せるよう、直前に組んだ原稿を 1 つだけ覚える。複数の原稿を
 * 繰り返し組むときは、原稿ごとに 1 つずつ作る。1 つを使い回しても結果は同じだが、互いの記録を
 * 消し合うので毎回すべての段落を組み直す。
 */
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
