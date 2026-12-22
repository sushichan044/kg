import type { EmphasisAnnotation } from "../../parser/annotation/emphasis-annotation";
import type { ManuscriptAnnotation } from "../../parser/annotation/manuscript-annotation";
import type { AnnotationPlacement } from "../annotation-placement";
import { PositionedInlineItem } from "../positioned-inline-item";
import { AnnotationClearance } from "./annotation-clearance";
import { BindingSequence } from "./binding-sequence";
import { BoundaryRule } from "./boundary-rule";
import type { CandidateLine } from "./candidate-line";
import { EmphasisPlacement } from "./emphasis-placement";
import { GroupRubyAllocation } from "./group-ruby-allocation";
import { JapaneseParagraph } from "./japanese-paragraph";
import { defaultJapaneseTypesettingProfile } from "./japanese-typesetting-profile";
import type { PositionedEmphasis } from "./line-annotations";
import type { MeasuredParagraph } from "./measure-paragraph";
import { NumeralPunctuation } from "./numeral-punctuation";
import { OversizedUnit } from "./oversized-unit";
import type { LineReach, ParagraphElement } from "./paragraph-layout";
import { positionLine } from "./position-line";
import type { RenderUnit } from "./position-line";
import { RubyAssociation } from "./ruby-association";
import { RubyLineLayout } from "./ruby-line-layout";
import type { RubyLineBase, RubyLinePlacement, RubyLineSegment } from "./ruby-line-layout";

type AnnotatedCandidate = CandidateLine &
  Readonly<{ rubyPlacements?: readonly RubyLinePlacement[] }>;

type CandidateResolution =
  | Readonly<{ kind: "candidate"; line: AnnotatedCandidate }>
  | Readonly<{ kind: "refused"; reason: string }>;

const unresolved = {
  kind: "refused",
  reason: "render units or reading clusters cannot be placed without splitting or collision",
} as const;

type ParagraphCandidates = Readonly<{
  elements: readonly ParagraphElement[];
  boundaryAllowed: (left: number, right: number) => boolean;
  reach: LineReach;
  resolve: (start: number, end: number, cursor: number) => CandidateResolution;
  emphasisForUnit: (unit: RenderUnit) => PositionedEmphasis | undefined;
}>;

export function paragraphCandidates(
  measured: MeasuredParagraph,
  annotations: readonly ManuscriptAnnotation[],
  lineLengthEm: number,
): ParagraphCandidates {
  const profile = defaultJapaneseTypesettingProfile;
  const characters = measured.atoms.map((atom, index) => ({
    boxAdvanceEm: atom.boxAdvanceEm,
    sourceGap: measured.suppressedIndexes.has(index),
    characterClass: atom.characterClass,
  }));
  const rubyInteriors = RubyAssociation.fittableInteriors(
    measured.rubyAssociations,
    characters.map(({ boxAdvanceEm }) => boxAdvanceEm),
    lineLengthEm,
    new Set(
      measured.groupReadings
        .filter(
          (group) =>
            Math.max(
              group.basePrefixEm.at(-1) ?? 0,
              group.pieces.reduce((sum, piece) => sum + piece.layoutSpan.advanceEm, 0),
            ) <= lineLengthEm,
        )
        .map((group) => group.association),
    ),
  );
  const rubyByIndex = new Map(
    measured.rubyAssociations.flatMap((association) =>
      association.indexes.map((index) => [index, association] as const),
    ),
  );
  const rubyBases: RubyLineBase[] = measured.atoms.map((atom, index) => {
    const association = rubyByIndex.get(index);
    return {
      lexicalClass: atom.characterClass,
      effectiveClass:
        association === undefined
          ? atom.characterClass
          : association.reading.kind === "jukugo"
            ? "cl-23"
            : "cl-22",
      advanceEm: atom.boxAdvanceEm,
      renderOffsetEm: atom.renderOffsetEm,
      sourceGap: measured.suppressedIndexes.has(index),
    };
  });
  const numeralPunctuation = NumeralPunctuation.collect(
    measured.atoms.map(({ grapheme }) => grapheme.value),
  );
  const bindsAsSequence = (leftIndex: number, rightIndex: number): boolean => {
    const left = measured.atoms[leftIndex]?.grapheme.value ?? "";
    const right = measured.atoms[rightIndex]?.grapheme.value ?? "";
    return (
      numeralPunctuation.has(leftIndex) ||
      numeralPunctuation.has(rightIndex) ||
      NumeralPunctuation.joinsDigits(left, right) ||
      (rubyBases[leftIndex]?.effectiveClass === "cl-08" &&
        rubyBases[rightIndex]?.effectiveClass === "cl-08" &&
        BindingSequence.contains(left, right))
    );
  };
  const oversizedInteriors = OversizedUnit.interiorBoundaries(
    measured.atoms,
    bindsAsSequence,
    lineLengthEm,
  );
  const resolveBoundary = (leftIndex: number, rightIndex: number): BoundaryRule | undefined => {
    const left = measured.atoms[leftIndex];
    const right = measured.atoms[rightIndex];
    const leftBase = rubyBases[leftIndex];
    const rightBase = rubyBases[rightIndex];
    if (
      left === undefined ||
      right === undefined ||
      leftBase === undefined ||
      rightBase === undefined
    )
      return undefined;
    const compound = rubyByIndex.get(leftIndex);
    const rubySpacingInterior =
      compound !== undefined &&
      compound === rubyByIndex.get(rightIndex) &&
      compound.reading.kind !== "mono";
    return BoundaryRule.resolve(leftBase.effectiveClass, rightBase.effectiveClass, profile, {
      bindingSequence: bindsAsSequence(leftIndex, rightIndex),
      oversized: rightIndex === leftIndex + 1 && oversizedInteriors.has(rightIndex),
      hyphenation: rightIndex === leftIndex + 1 && measured.hyphenAdvances.has(rightIndex),
      runInterior: left.runIndex === right.runIndex,
      rubyInterior: rubyInteriors.has(rightIndex),
      rubySpacingInterior,
      sourceGap:
        measured.suppressedIndexes.has(leftIndex) || measured.suppressedIndexes.has(rightIndex),
    });
  };
  const boundaries = Array.from({ length: characters.length + 1 }, (_, boundary) =>
    resolveBoundary(boundary - 1, boundary),
  );
  const nextVisible = Array.from<number>({ length: characters.length + 1 }).fill(characters.length);
  for (let index = characters.length - 1; index >= 0; index -= 1) {
    nextVisible[index] =
      characters[index]?.sourceGap === true ? (nextVisible[index + 1] ?? characters.length) : index;
  }
  const acrossGaps = characters.map((_, left) =>
    resolveBoundary(left, nextVisible[left + 1] ?? characters.length),
  );
  const paragraph = JapaneseParagraph.of(
    rubyBases.map((base) => ({
      boxAdvanceEm: base.advanceEm,
      characterClass: base.lexicalClass,
      effectiveClass: base.effectiveClass,
      sourceGap: base.sourceGap,
    })),
    boundaries,
    profile,
    lineLengthEm,
    measured.hyphenAdvances,
  );
  // ルビが親文字を広げうる幅の上限。読みの長さと、隣の読みとの間に空ける幅を超えることはない。
  const readingEm = characters.map(() => 0);
  for (const { start, end, pieces } of [
    ...measured.candidateReadings,
    ...measured.groupReadings.map(({ association, pieces }) => ({
      start: association.indexes[0] ?? 0,
      end: (association.indexes.at(-1) ?? -1) + 1,
      pieces,
    })),
  ]) {
    const widthEm = pieces.reduce((sum, piece) => sum + piece.layoutSpan.advanceEm, 1);
    for (let index = start; index < end; index += 1)
      readingEm[index] = (readingEm[index] ?? 0) + widthEm;
  }
  const readingPrefixEm = JapaneseParagraph.prefixAdvances(readingEm);
  const readingIndex = RubyLineLayout.index(measured.candidateReadings);
  const groupByIndex = new Map(
    measured.groupReadings.flatMap((group) =>
      group.association.indexes.map((index) => [index, group] as const),
    ),
  );
  const emphasisBySource = new Map<
    number,
    Readonly<{ annotation: EmphasisAnnotation; order: number }>
  >();
  const globalStart = measured.atoms[0]?.grapheme.range.graphemes.start ?? 0;
  for (const [order, annotation] of annotations.entries()) {
    if (annotation.kind !== "emphasis") continue;
    const start = Math.max(annotation.range.graphemes.start, globalStart);
    const end = Math.min(annotation.range.graphemes.end, globalStart + characters.length);
    for (let index = start; index < end; index += 1)
      if (!emphasisBySource.has(index)) emphasisBySource.set(index, { annotation, order });
  }
  const emphasisForUnit = (unit: RenderUnit): PositionedEmphasis | undefined => {
    if (
      !EmphasisPlacement.accepts(
        measured.atoms[unit.range.graphemes.start - globalStart]?.characterClass,
      )
    )
      return undefined;
    let selected: Readonly<{ annotation: EmphasisAnnotation; order: number }> | undefined;
    for (let index = unit.range.graphemes.start; index < unit.range.graphemes.end; index += 1) {
      const candidate = emphasisBySource.get(index);
      if (candidate !== undefined && (selected === undefined || candidate.order < selected.order))
        selected = candidate;
    }
    return selected === undefined
      ? undefined
      : { annotation: selected.annotation, placement: EmphasisPlacement.of(unit.renderSpan) };
  };
  const resolve = (start: number, end: number, cursor: number): CandidateResolution => {
    if (
      measured.candidateReadings.length === 0 &&
      measured.groupReadings.length === 0 &&
      emphasisBySource.size === 0
    )
      return { kind: "candidate", line: paragraph.resolveCandidate(start, end) };
    const effectiveEnd = nextVisible[end] === characters.length ? characters.length : end;
    const groups = new Set<GroupRubyAllocation>();
    for (let index = start; index < effectiveEnd; index += 1) {
      const group = groupByIndex.get(index);
      if (group !== undefined) groups.add(group);
    }
    const assigned: RubyLineSegment[] = [];
    let nextCursor = cursor;
    for (const group of groups) {
      const allocation = GroupRubyAllocation.assign(
        group,
        start,
        effectiveEnd,
        nextCursor,
        lineLengthEm,
      );
      const physical = allocation.segment;
      const first = measured.atoms[Math.max(physical.start, nextVisible[start] ?? start)];
      const last = measured.atoms[Math.min(physical.end, end) - 1];
      if (first === undefined || last === undefined) return unresolved;
      const firstRun = first.combineRun ? measured.runs[first.runIndex] : undefined;
      const lastRun = last.combineRun ? measured.runs[last.runIndex] : undefined;
      assigned.push({
        ...physical,
        start:
          firstRun === undefined
            ? Math.max(physical.start, nextVisible[start] ?? start)
            : firstRun.range.graphemes.start - globalStart,
        end:
          lastRun === undefined
            ? Math.min(physical.end, end)
            : lastRun.range.graphemes.end - globalStart,
      });
      nextCursor = allocation.nextCursor;
    }
    const result = RubyLineLayout.resolve(
      rubyBases,
      readingIndex,
      start,
      end,
      (metrics) => paragraph.resolveCandidate(start, end, metrics),
      assigned,
    );
    if (result === undefined) return unresolved;
    const areas: AnnotationPlacement[][] = result.placements.map((reading) =>
      reading.items.map((item) => item.placement),
    );
    if (emphasisBySource.size > 0) {
      const positioned = positionLine(measured.atoms, measured.suppressedIndexes, result.line);
      if (positioned === undefined) return unresolved;
      for (const unit of positioned.items.filter(PositionedInlineItem.isRenderUnit)) {
        const mark = emphasisForUnit(unit);
        if (mark !== undefined && mark.annotation.mark !== "") areas.push([mark.placement]);
      }
    }
    const clearance = AnnotationClearance.resolve(areas);
    if (clearance.kind === "refused") return clearance;
    return {
      kind: "candidate",
      line: { ...result.line, nextCursor, rubyPlacements: result.placements },
    };
  };
  return {
    elements: paragraph.elements,
    resolve,
    boundaryAllowed: (left, right) =>
      (right === left + 1 ? boundaries[right] : acrossGaps[left])?.break.kind !== "prohibited",
    reach: (start, end) => {
      const { minimumEm, maximumEm } = paragraph.sizeRange(start, end);
      if (minimumEm > lineLengthEm) return "long";
      return maximumEm + (readingPrefixEm[end] ?? 0) - (readingPrefixEm[start] ?? 0) < lineLengthEm
        ? "short"
        : "reachable";
    },
    emphasisForUnit,
  };
}
