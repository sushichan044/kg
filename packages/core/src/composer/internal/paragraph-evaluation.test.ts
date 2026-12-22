import { expect, test } from "vite-plus/test";

import { CandidateLine } from "./candidate-line";
import { defaultParagraphEvaluation } from "./paragraph-evaluation";
import type { SpacingSlot } from "./spacing-slot";

function expandedLine(slotCount: number, excessPerSlotEm: number): CandidateLine {
  const slots: SpacingSlot[] = Array.from({ length: slotCount }, (_, index) => ({
    kind: "gap",
    boundary: index + 1,
  }));
  return CandidateLine.resolve(
    {
      start: 0,
      contentStart: 0,
      end: slotCount + 1,
      suppressedIndexes: [],
      boxesSizeEm: 6 - slotCount * excessPerSlotEm,
      terminal: false,
      lastVisible: slotCount,
      lastAdvance: 1,
      canHang: false,
      pairValues: slots.map((slot) => ({ slot, spacing: { kind: "glue", naturalWidthEm: 0 } })),
      unitsFor: () => [],
      finalExpansion: { slots, costPerEm: 4 },
    },
    6,
  );
}

function shrunkLine(deformationRatio: number): CandidateLine {
  return { ...naturalLine(), break: { kind: "shrunk" }, deformationRatio, deformationCost: 1 };
}

function naturalLine(): CandidateLine {
  return { ...expandedLine(1, 0), break: { kind: "natural" }, deformationCost: 0 };
}

function isolatedLine(): CandidateLine {
  return { ...naturalLine(), break: { kind: "paragraph-end" }, isolatedEnding: true };
}

function compare(left: CandidateLine, right: CandidateLine): number {
  const leftScore = defaultParagraphEvaluation.scoreFor(left, 0).score;
  const rightScore = defaultParagraphEvaluation.scoreFor(right, 0).score;
  return leftScore.map((value, index) => value - (rightScore[index] ?? 0)).find(Boolean) ?? 0;
}

test("prefers a lightly shrunk line over leaving one character on the last line", () => {
  const difference = compare(shrunkLine(0.5), isolatedLine());

  expect(difference).toBeLessThan(0);
});

test("leaves one character on the last line rather than squeezing a line tight", () => {
  const difference = compare(isolatedLine(), shrunkLine(1));

  expect(difference).toBeLessThan(0);
});

test("leaves one character on the last line rather than opening up a line", () => {
  const difference = compare(isolatedLine(), expandedLine(1, 0.1));

  expect(difference).toBeLessThan(0);
});

test("prefers less total expansion over a smaller excess spread across more gaps", () => {
  const oneGap = expandedLine(1, 0.1);
  const fourGaps = expandedLine(4, 0.08);

  const oneGapScore = defaultParagraphEvaluation.scoreFor(oneGap, 0).score;
  const fourGapScore = defaultParagraphEvaluation.scoreFor(fourGaps, 0).score;

  expect(oneGap.break.kind).toBe("stretched");
  expect(fourGaps.break.kind).toBe("stretched");
  expect(oneGapScore[1]).toBeLessThan(fourGapScore[1]);
});
