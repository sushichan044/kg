import type { EmphasisAnnotation } from "../../parser/annotation/emphasis-annotation";
import type { ManuscriptAnnotation } from "../../parser/annotation/manuscript-annotation";
import { ManuscriptRange } from "../../range/manuscript-range";
import type { AnnotationPlacement } from "../annotation-placement";
import type { ComposedAnnotationFragment } from "../composed-annotation-fragment";
import type { SuppressedInlineItem } from "../composed-inline-item";
import { MeasurementTextRange } from "../measurement-text-range";
import type { PositionedInlineItem } from "../positioned-inline-item";
import { SourcePlacement } from "../source-placement";
import { EPSILON } from "./epsilon";
import type { RenderUnit } from "./position-line";
import type { RubyLinePlacement } from "./ruby-line-layout";

type SourceGlue = Extract<PositionedInlineItem, { kind: "glue"; origin: "source" }>;

export type PositionedEmphasis = Readonly<{
  annotation: EmphasisAnnotation;
  placement: AnnotationPlacement;
}>;

function continuationFor(annotation: ManuscriptAnnotation, range: ManuscriptRange) {
  const starts = range.graphemes.start === annotation.range.graphemes.start;
  const ends = range.graphemes.end === annotation.range.graphemes.end;
  if (starts && ends) return "whole" as const;
  if (starts) return "start" as const;
  if (ends) return "end" as const;
  return "middle" as const;
}

function annotationFragmentRange(
  graphemes: readonly RenderUnit[],
  suppressed: readonly SuppressedInlineItem[],
  sourceGlues: readonly SourceGlue[],
  annotation: ManuscriptAnnotation,
): ManuscriptRange | null {
  return ManuscriptRange.merge([
    ...graphemes
      .flatMap((unit) => unit.sources.flatMap(SourcePlacement.ranges))
      .filter((range) => ManuscriptRange.overlaps(range, annotation.range)),
    ...suppressed
      .filter(({ range }) => ManuscriptRange.overlaps(range, annotation.range))
      .map(({ range }) => range),
    ...sourceGlues
      .filter(({ range }) => ManuscriptRange.overlaps(range, annotation.range))
      .map(({ range }) => range),
  ]);
}

export function annotationFragments(
  graphemes: readonly RenderUnit[],
  suppressed: readonly SuppressedInlineItem[],
  sourceGlues: readonly SourceGlue[],
  annotations: readonly ManuscriptAnnotation[],
  candidatePlacements: readonly RubyLinePlacement[],
  emphasisForUnit: (unit: RenderUnit) => PositionedEmphasis | undefined,
): ComposedAnnotationFragment[] | undefined {
  const fragments: ComposedAnnotationFragment[] = [];

  for (const annotation of annotations) {
    const covered = graphemes.filter(({ range }) =>
      ManuscriptRange.overlaps(range, annotation.range),
    );
    const fragmentRange = annotationFragmentRange(graphemes, suppressed, sourceGlues, annotation);
    const first = covered[0];
    const last = covered.at(-1);
    if (fragmentRange === null || first === undefined || last === undefined) continue;

    const common = {
      annotationRange: annotation.range,
      fragmentRange,
      continuation: continuationFor(annotation, fragmentRange),
    } as const;

    switch (annotation.kind) {
      case "bold":
      case "italic": {
        fragments.push({ kind: annotation.kind, ...common });
        break;
      }
      case "emphasis": {
        fragments.push({
          kind: "emphasis",
          mark: annotation.mark,
          placements: covered.flatMap((unit) => {
            const mark = emphasisForUnit(unit);
            return mark?.annotation === annotation ? [mark.placement] : [];
          }),
          ...common,
        });
        break;
      }
      case "ruby": {
        const resolved = candidatePlacements.filter(
          ({ segment }) => segment.association.baseRange === annotation.range,
        );
        if (resolved.length > 0) {
          let textOffset = 0;
          const readingItems = resolved.flatMap(({ items }) => {
            const mapped = items.map((item) => ({
              ...item,
              textRange: MeasurementTextRange.of({
                start: textOffset + item.textRange.start,
                end: textOffset + item.textRange.end,
              }),
            }));
            textOffset += items.at(-1)?.textRange.end ?? 0;
            return mapped;
          });
          fragments.push({
            kind: "ruby",
            rubyKind: annotation.reading.kind,
            reading: readingItems.map(({ value }) => value).join(""),
            readingItems,
            ...common,
          });
          break;
        }
        return undefined;
      }
    }
  }

  for (const unit of graphemes.filter((glyph) => glyph.kind === "combined-glyph")) {
    const readings = fragments.filter(
      (fragment) =>
        fragment.kind === "ruby" && ManuscriptRange.overlaps(fragment.fragmentRange, unit.range),
    );
    for (const [index, left] of readings.entries()) {
      if (left.kind !== "ruby") continue;
      if (
        readings
          .slice(index + 1)
          .some(
            (right) =>
              right.kind === "ruby" &&
              left.readingItems.some(({ placement: a }) =>
                right.readingItems.some(
                  ({ placement: b }) =>
                    a.inlineSpan.offsetEm <
                      b.inlineSpan.offsetEm + b.inlineSpan.advanceEm - EPSILON &&
                    b.inlineSpan.offsetEm <
                      a.inlineSpan.offsetEm + a.inlineSpan.advanceEm - EPSILON &&
                    a.blockOffsetEm < b.blockOffsetEm + b.blockSizeEm &&
                    b.blockOffsetEm < a.blockOffsetEm + a.blockSizeEm,
                ),
              ),
          )
      )
        return undefined;
    }
  }
  return fragments;
}
