import { expect, test } from "vite-plus/test";

import { CandidateLine } from "./candidate-line";
import {
  addScore,
  compareScores,
  defaultParagraphEvaluation,
  ZERO_SCORE,
} from "./paragraph-evaluation";
import type { Density } from "./paragraph-evaluation";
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

function line(
  kind: CandidateLine["break"]["kind"],
  deformationRatio = 0,
  isolatedEnding = false,
): CandidateLine {
  return {
    ...expandedLine(1, 0),
    break: { kind },
    deformationRatio,
    deformationCost: deformationRatio,
    finalExpansionBadness: 0,
    isolatedEnding,
  };
}

function scoreOf(lines: readonly CandidateLine[]) {
  let score = ZERO_SCORE;
  let density: Density = 0;
  for (const candidate of lines) {
    const evaluated = defaultParagraphEvaluation.scoreFor(candidate, density);
    score = addScore(score, evaluated.score);
    density = evaluated.density;
  }
  return score;
}

test.each([
  {
    description: "two lightly shrunk lines over one line squeezed solid",
    preferred: [line("shrunk", 0.4), line("shrunk", 0.4)],
    rejected: [line("natural"), line("shrunk", 1)],
  },
  {
    description: "a slightly opened line over one squeezed solid",
    preferred: [line("stretched", 0.16)],
    rejected: [line("shrunk", 1)],
  },
  {
    description: "a line squeezed solid over a widely opened one",
    preferred: [line("shrunk", 1)],
    rejected: [line("stretched", 0.33)],
  },
  {
    description: "shrinking over hanging when both are light",
    preferred: [line("shrunk", 0.4)],
    rejected: [line("hanging")],
  },
  {
    description: "hanging over opening a line",
    preferred: [line("hanging")],
    rejected: [line("stretched", 0.1)],
  },
  {
    description: "a natural line over any adjusted one",
    preferred: [line("natural")],
    rejected: [line("shrunk", 0.01)],
  },
  {
    description: "a lightly shrunk line over one character on the last line",
    preferred: [line("shrunk", 0.4), line("paragraph-end")],
    rejected: [line("natural"), line("paragraph-end", 0, true)],
  },
  {
    description: "one character on the last line over squeezing a line solid",
    preferred: [line("natural"), line("paragraph-end", 0, true)],
    rejected: [line("shrunk", 1), line("paragraph-end")],
  },
  {
    description: "one character on the last line over opening a natural line",
    preferred: [line("natural"), line("paragraph-end", 0, true)],
    rejected: [line("stretched", 0.1), line("paragraph-end")],
  },
  {
    description: "similar neighbours over a tight line next to a loose one",
    preferred: [line("shrunk", 0.6), line("natural"), line("stretched", 0.6)],
    rejected: [line("natural"), line("shrunk", 0.6), line("stretched", 0.6)],
  },
  {
    description: "any adjusted line over one that misses the line length",
    preferred: [line("stretched", 1), line("stretched", 1), line("stretched", 1)],
    rejected: [line("forced", 0.01)],
  },
])("prefers $description", ({ preferred, rejected }) => {
  const difference = compareScores(scoreOf(preferred), scoreOf(rejected));

  expect(difference).toBeLessThan(0);
});

test("prefers less total expansion over a smaller excess spread across more gaps", () => {
  const oneGap = expandedLine(1, 0.1);
  const fourGaps = expandedLine(4, 0.08);

  const difference = compareScores(scoreOf([oneGap]), scoreOf([fourGaps]));

  expect(oneGap.break.kind).toBe("stretched");
  expect(fourGaps.break.kind).toBe("stretched");
  expect(difference).toBeLessThan(0);
});
