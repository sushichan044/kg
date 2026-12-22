import type { ManuscriptAnnotation } from "../../parser/annotation/manuscript-annotation";
import type { ParsedManuscript } from "../../parser/parsed-manuscript";
import type { ManuscriptRange } from "../../range/manuscript-range";
import type { NovelLine } from "../novel-line";
import { PositionedInlineItem } from "../positioned-inline-item";
import { SourcePlacement } from "../source-placement";

function sameRange(left: ManuscriptRange, right: ManuscriptRange): boolean {
  return (
    left.source.start === right.source.start &&
    left.source.end === right.source.end &&
    left.display.start === right.display.start &&
    left.display.end === right.display.end &&
    left.graphemes.start === right.graphemes.start &&
    left.graphemes.end === right.graphemes.end
  );
}

function rangeKey(range: ManuscriptRange): string {
  return `${range.source.start}:${range.source.end}:${range.display.start}:${range.display.end}:${range.graphemes.start}:${range.graphemes.end}`;
}

export const NovelSourceContract = {
  matches: (manuscript: ParsedManuscript, lines: readonly NovelLine[]): boolean => {
    const expected = manuscript.graphemes.filter(
      ({ value }) => !["\n", "\r", "\r\n"].includes(value),
    );
    const members = new Map(expected.map((grapheme) => [grapheme.range.graphemes.start, grapheme]));
    const seen = new Set<number>();
    for (const line of lines) {
      for (const item of line.items) {
        const ranges = PositionedInlineItem.isRenderUnit(item)
          ? item.sources.flatMap(SourcePlacement.ranges)
          : item.kind === "suppressed" || (item.kind === "glue" && item.origin === "source")
            ? [item.range]
            : [];
        if (ranges.length === 0) continue;
        if (
          !("value" in item) ||
          item.value !==
            manuscript.displayText.slice(item.range.display.start, item.range.display.end)
        )
          return false;
        for (const range of ranges) {
          const member = members.get(range.graphemes.start);
          if (
            member === undefined ||
            seen.has(range.graphemes.start) ||
            !sameRange(member.range, range)
          )
            return false;
          seen.add(range.graphemes.start);
        }
      }
    }
    return (
      seen.size === expected.length &&
      NovelSourceContract.preservesReadings(manuscript.annotations, lines)
    );
  },

  /**
   * 行に分かれたルビの読みが、合わせて元の読みに戻るかどうか。
   */
  preservesReadings: (
    annotations: readonly ManuscriptAnnotation[],
    lines: readonly NovelLine[],
  ): boolean => {
    const readings = new Map<string, string[]>();
    for (const { annotations: fragments } of lines) {
      for (const fragment of fragments) {
        if (fragment.kind !== "ruby") continue;
        const key = rangeKey(fragment.annotationRange);
        const parts = readings.get(key);
        if (parts === undefined) readings.set(key, [fragment.reading]);
        else parts.push(fragment.reading);
      }
    }
    return annotations.every((annotation) => {
      if (annotation.kind !== "ruby") return true;
      const reading =
        annotation.reading.kind === "group"
          ? annotation.reading.text
          : annotation.reading.segments.join("");
      return (readings.get(rangeKey(annotation.range)) ?? []).join("") === reading;
    });
  },
} as const;
