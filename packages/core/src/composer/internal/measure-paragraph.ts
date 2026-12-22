import {
  isSentenceEndingMark,
  tateChuYokoHorizontalText,
  verticalText,
} from "../../internal/japanese-punctuation";
import { graphemeSegmenter } from "../../internal/segmenter";
import type { ManuscriptAnnotation } from "../../parser/annotation/manuscript-annotation";
import type { ParsedGrapheme } from "../../parser/parsed-grapheme";
import { ManuscriptRange } from "../../range/manuscript-range";
import type { PresentationKind } from "../presentation-kind";
import { CompositionRun } from "./composition-run";
import { GroupRubyAllocation } from "./group-ruby-allocation";
import { Hyphenation } from "./hyphenation";
import { defaultJapaneseTypesettingProfile } from "./japanese-typesetting-profile";
import type { JapaneseCharacterClass } from "./japanese-typesetting-rules";
import type { MeasurementSession } from "./measurement-session";
import { RubyAssociation } from "./ruby-association";
import type { RubyLineSegment } from "./ruby-line-layout";
import { SourceSpace } from "./source-space";
import { StraightQuotes } from "./straight-quotes";

const TYPESETTING_PROFILE = defaultJapaneseTypesettingProfile;

export type MeasuredAtom = Readonly<{
  grapheme: ParsedGrapheme;
  runIndex: number;
  renderGroup: number;
  characterClass: JapaneseCharacterClass;
  boxAdvanceEm: number;
  renderAdvanceEm: number;
  renderOffsetEm: number;
  presentation: PresentationKind;
  clusterRange: ManuscriptRange | null;
  combineRun: boolean;
  horizontalAdvanceEm: number | null;
  fallback: boolean;
}>;

export type MeasuredParagraph = Readonly<{
  runs: readonly CompositionRun[];
  rubyAssociations: readonly RubyAssociation[];
  atoms: readonly MeasuredAtom[];
  suppressedIndexes: ReadonlySet<number>;
  candidateReadings: readonly RubyLineSegment[];
  groupReadings: readonly GroupRubyAllocation[];
  /**
   * 英単語の途中で行を分けてよい境界と、そのとき行末に補うハイフンの送り幅。
   */
  hyphenAdvances: ReadonlyMap<number, number>;
}>;

function styleGroups(run: CompositionRun, annotations: readonly ManuscriptAnnotation[]) {
  const groups: Array<{
    members: ParsedGrapheme[];
    style: { weight: 400 | 700; slant: "normal" | "italic" };
  }> = [];
  if (annotations.length === 0)
    return [{ members: run.members, style: { weight: 400, slant: "normal" } as const }];
  for (const member of run.members) {
    const styles = annotations.filter(
      (annotation) =>
        (annotation.kind === "bold" || annotation.kind === "italic") &&
        ManuscriptRange.overlaps(annotation.range, member.range),
    );
    const weight = styles.some(({ kind }) => kind === "bold") ? 700 : 400;
    const slant = styles.some(({ kind }) => kind === "italic") ? "italic" : "normal";
    const last = groups.at(-1);
    if (
      last !== undefined &&
      (run.presentation !== "sideways" ||
        (last.style.weight === weight && last.style.slant === slant))
    )
      last.members.push(member);
    else groups.push({ members: [member], style: { weight, slant } });
  }
  return groups;
}

/**
 * シェーピング後の送り幅を保ちつつ、部分的な注釈をそれぞれの親文字に留める。
 */
export function measureParagraph(
  sourceLine: readonly ParsedGrapheme[],
  annotations: readonly ManuscriptAnnotation[],
  measurements: MeasurementSession,
  additionalSentenceEndingMarks: string,
): MeasuredParagraph | undefined {
  const runs = CompositionRun.recognize(sourceLine, additionalSentenceEndingMarks);
  const rubyAssociations = RubyAssociation.collect(annotations, sourceLine);
  const styles = annotations.filter(({ kind }) => kind === "bold" || kind === "italic");
  const atoms: MeasuredAtom[] = [];
  const closingQuotes = StraightQuotes.closing(runs);
  const rubyBases = new Set(rubyAssociations.flatMap(({ indexes }) => indexes));
  const hyphenAdvances = new Map<number, number>();
  let renderGroup = 0;
  for (const [runIndex, run] of runs.entries()) {
    const partialRuby =
      run.presentation === "sideways" &&
      rubyAssociations.some(
        ({ baseRange }) =>
          ManuscriptRange.overlaps(baseRange, run.range) &&
          (baseRange.graphemes.start > run.range.graphemes.start ||
            baseRange.graphemes.end < run.range.graphemes.end),
      );
    const hyphenationPoints =
      run.presentation === "sideways"
        ? Hyphenation.points(run.members.map(({ value }) => value).join(""))
        : new Set<number>();
    const runStart = run.members[0]?.range.display.start ?? 0;
    for (const group of styleGroups(run, styles)) {
      renderGroup += 1;
      const text = group.members.map(({ value }) => value).join("");
      const style =
        group.style.weight === 400 && group.style.slant === "normal" ? undefined : group.style;
      const pieces = measurements.pieces(
        run.presentation === "mixed" ? verticalText(text) : text,
        "base",
        run.presentation,
        style,
      );
      if (pieces === undefined) return undefined;
      const clusteredSideways =
        run.presentation === "sideways" &&
        measurements.get(text, "base", run.presentation, style)?.kind === "clustered";
      const horizontalAdvanceEm =
        run.presentation === "tate-chu-yoko"
          ? measurements.get(tateChuYokoHorizontalText(text), "base", "sideways", style)?.advanceEm
          : null;
      if (horizontalAdvanceEm === undefined || horizontalAdvanceEm === 0) return undefined;
      const combineRun =
        run.presentation === "tate-chu-yoko" ||
        pieces.length < group.members.length ||
        (clusteredSideways && group.members.length > 1 && !partialRuby);
      const hyphenAdvanceEm =
        hyphenationPoints.size === 0
          ? undefined
          : measurements.get(Hyphenation.mark, "base", run.presentation, style)?.advanceEm;
      let memberStart = 0;
      for (const piece of pieces) {
        const memberCount = [...graphemeSegmenter.segment(piece.value)].length;
        const members = group.members.slice(memberStart, memberStart + memberCount);
        const clusterRange =
          memberCount > 1 ? ManuscriptRange.merge(members.map(({ range }) => range)) : null;
        const pieceStart = members[0]?.range.display.start ?? 0;
        // 書体が変わる位置では、補うハイフンをどちらの書体で描くか決まらないので分けない。
        // ルビの付いた単語は、読みを分ける位置が決まらないので分けない。
        if (
          hyphenAdvanceEm !== undefined &&
          memberStart > 0 &&
          hyphenationPoints.has(pieceStart - runStart) &&
          !rubyBases.has(atoms.length - 1) &&
          !rubyBases.has(atoms.length)
        )
          hyphenAdvances.set(atoms.length, hyphenAdvanceEm);
        for (const [memberIndex, grapheme] of members.entries()) {
          const first = memberIndex === 0;
          const renderAdvanceEm = first ? piece.renderSpan.advanceEm : 0;
          const measuredAdvanceEm = first ? piece.layoutSpan.advanceEm : 0;
          const sentenceEndingMark = isSentenceEndingMark(
            grapheme.value,
            additionalSentenceEndingMarks,
          );
          const characterClass = sentenceEndingMark
            ? "cl-04"
            : closingQuotes.has(grapheme)
              ? "cl-02"
              : TYPESETTING_PROFILE.classify({
                  value: grapheme.value,
                  presentation: run.presentation,
                });
          const metrics = TYPESETTING_PROFILE.boxMetrics(
            characterClass,
            sentenceEndingMark && !combineRun ? 1 : measuredAdvanceEm,
          );
          atoms.push({
            grapheme,
            runIndex,
            renderGroup,
            characterClass,
            boxAdvanceEm: metrics.advanceEm,
            renderAdvanceEm,
            renderOffsetEm:
              metrics.renderOffsetEm +
              (first ? piece.renderSpan.offsetEm - piece.layoutSpan.offsetEm : 0),
            presentation: run.presentation,
            clusterRange,
            combineRun,
            horizontalAdvanceEm,
            fallback: piece.fallback === true,
          });
        }
        memberStart += memberCount;
      }
    }
  }

  const candidateReadings: RubyLineSegment[] = [];
  const groupReadings: GroupRubyAllocation[] = [];
  const baseAdvances = atoms.map((atom) => atom.boxAdvanceEm);
  const physicalRange = (first: number, last: number) => {
    const left = atoms[first];
    const right = atoms[last];
    while (
      first > 0 &&
      left?.combineRun === true &&
      atoms[first - 1]?.renderGroup === left.renderGroup
    )
      first -= 1;
    while (
      last + 1 < atoms.length &&
      right?.combineRun === true &&
      atoms[last + 1]?.renderGroup === right.renderGroup
    )
      last += 1;
    return { start: first, end: last + 1 };
  };
  for (const association of rubyAssociations) {
    const { indexes } = association;
    const readingTexts =
      association.reading.kind === "group"
        ? [association.reading.text]
        : association.reading.segments;
    if (readingTexts.some((text) => measurements.pieces(text, "ruby") === undefined))
      return undefined;

    if (association.reading.kind === "group") {
      const pieces = measurements.pieces(association.reading.text, "ruby");
      if (pieces === undefined) return undefined;
      const group = GroupRubyAllocation.prepare(association, pieces, baseAdvances);
      if (group === undefined) return undefined;
      groupReadings.push(group);
      continue;
    }

    for (const [segmentIndex, index] of indexes.entries()) {
      const segment = association.reading.segments[segmentIndex];
      const atom = atoms[index];
      if (segment === undefined || atom === undefined) continue;
      const pieces = measurements.pieces(segment, "ruby");
      if (pieces === undefined) return undefined;
      candidateReadings.push({ association, ...physicalRange(index, index), pieces });
    }
  }

  const sourceSpaces = SourceSpace.collect(
    sourceLine,
    atoms.map(({ boxAdvanceEm }) => boxAdvanceEm),
    additionalSentenceEndingMarks,
  );
  return {
    atoms,
    runs,
    rubyAssociations,
    candidateReadings,
    groupReadings,
    hyphenAdvances,
    suppressedIndexes: new Set(
      sourceSpaces.filter((space) => space.edgeBehavior === "suppress").map((space) => space.index),
    ),
  };
}
