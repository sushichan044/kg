import { ManuscriptRange } from "../../range/manuscript-range";
import type { RangeOffset } from "../../range/manuscript-range";
import type { ComposedAnnotationFragment } from "../composed-annotation-fragment";
import type { NovelLine } from "../novel-line";
import type { PositionedInlineItem } from "../positioned-inline-item";
import type { SourcePlacement } from "../source-placement";

/**
 * 段落の先頭を原点として組んだ行。原稿の中での位置を持たないので、前の段落が伸び縮みしても使い回せる。
 */
export type ComposedParagraph = Readonly<{ lineCount: number; lines: readonly NovelLine[] }>;

/**
 * 組んだ段落を、原稿の中の位置に置いたもの。
 */
export type PlacedParagraph = Readonly<{ paragraph: ComposedParagraph; origin: RangeOffset }>;

/**
 * 置いた段落の `index` 番目の行。
 */
export type PlacedLine = Readonly<{ placed: PlacedParagraph; index: number }>;

function placeSource(placement: SourcePlacement, origin: RangeOffset): SourcePlacement {
  return placement.kind === "exact"
    ? { ...placement, range: ManuscriptRange.shift(placement.range, origin) }
    : {
        ...placement,
        ranges: placement.ranges.map((range) => ManuscriptRange.shift(range, origin)),
      };
}

function placeItem(item: PositionedInlineItem, origin: RangeOffset): PositionedInlineItem {
  switch (item.kind) {
    case "glyph":
    case "combined-glyph": {
      return {
        ...item,
        range: ManuscriptRange.shift(item.range, origin),
        sources: item.sources.map((source) => placeSource(source, origin)),
      };
    }
    case "suppressed": {
      return { ...item, range: ManuscriptRange.shift(item.range, origin) };
    }
    case "glue": {
      return item.origin === "source"
        ? { ...item, range: ManuscriptRange.shift(item.range, origin) }
        : item;
    }
    case "kern": {
      return item;
    }
    default: {
      return item satisfies never;
    }
  }
}

function placeAnnotation(
  annotation: ComposedAnnotationFragment,
  origin: RangeOffset,
): ComposedAnnotationFragment {
  return {
    ...annotation,
    annotationRange: ManuscriptRange.shift(annotation.annotationRange, origin),
    fragmentRange: ManuscriptRange.shift(annotation.fragmentRange, origin),
  };
}

export const PlacedParagraph = {
  lineAt: ({ paragraph, origin }: PlacedParagraph, index: number): NovelLine | undefined => {
    const line = paragraph.lines[index];
    if (line?.range == null) return line;
    return {
      ...line,
      range: ManuscriptRange.shift(line.range, origin),
      items: line.items.map((item) => placeItem(item, origin)),
      annotations: line.annotations.map((annotation) => placeAnnotation(annotation, origin)),
    };
  },

  lines: (placed: PlacedParagraph): NovelLine[] =>
    placed.paragraph.lines.flatMap((_, index) => PlacedParagraph.lineAt(placed, index) ?? []),

  rangeAt: ({ paragraph, origin }: PlacedParagraph, index: number): ManuscriptRange | null => {
    const range = paragraph.lines[index]?.range ?? null;
    return range === null ? null : ManuscriptRange.shift(range, origin);
  },
} as const;
