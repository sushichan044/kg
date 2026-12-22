import type { BoundaryRule } from "./boundary-rule";
import type { BoxAdjustment } from "./box-adjustment";
import { CandidateLine } from "./candidate-line";
import { adjustmentUnits } from "./japanese-adjustment-units";
import type { JapaneseSpacingOpportunity } from "./japanese-adjustment-units";
import type { JapaneseTypesettingProfile } from "./japanese-typesetting-profile";
import type { JapaneseBoundaryClass, JapaneseCharacterClass } from "./japanese-typesetting-rules";
import type { ParagraphElement } from "./paragraph-layout";

type JapaneseParagraphCharacter = ParagraphElement &
  Readonly<{ characterClass: JapaneseCharacterClass; effectiveClass: JapaneseBoundaryClass }>;

export type JapaneseParagraph = Readonly<{
  elements: readonly ParagraphElement[];
  resolveCandidate: (start: number, end: number, metrics?: CandidateMetrics) => CandidateLine;
  /**
   * 行のアキを詰め切った幅の下限と、上限まで空けた幅の上限。ルビが広げる幅は含めない。
   */
  sizeRange: (start: number, end: number) => Readonly<{ minimumEm: number; maximumEm: number }>;
}>;

export type CandidateMetrics = Readonly<{
  boxAdjustments: readonly BoxAdjustment[];
  extraSpacings: ReadonlyArray<Readonly<{ boundary: number; widthEm: number }>>;
}>;

/**
 * `sizeRange` が見込む、行頭と行末の調整の余裕。行頭と行末のアキはそれぞれ二分、
 * ぶら下げる句読点も二分を超えない。
 */
const EDGE_SLACK_EM = 1;

/**
 * 隣の字に付くだけで、最終行の字数には数えない約物のクラス。
 */
const UNCOUNTED_MARKS: ReadonlySet<JapaneseCharacterClass> = new Set([
  "cl-01",
  "cl-02",
  "cl-04",
  "cl-06",
  "cl-07",
]);

/**
 * JLReq 3.5.3 が避けるとする、段落の最終行が1字だけになる場合。
 */
function isIsolatedEnding(
  characters: readonly JapaneseParagraphCharacter[],
  start: number,
  contentStart: number,
): boolean {
  if (start === 0) return false;
  let count = 0;
  for (let index = contentStart; index < characters.length; index += 1) {
    const character = characters[index];
    if (character === undefined || character.sourceGap) continue;
    if (!UNCOUNTED_MARKS.has(character.characterClass)) count += 1;
    if (count > 1) return false;
  }
  return true;
}

export const JapaneseParagraph = {
  prefixAdvances: (advancesEm: readonly number[]): number[] => {
    const prefix = [0];
    for (const advance of advancesEm) prefix.push((prefix.at(-1) ?? 0) + advance);
    return prefix;
  },
  of: (
    characters: readonly JapaneseParagraphCharacter[],
    boundaries: ReadonlyArray<BoundaryRule | undefined>,
    profile: JapaneseTypesettingProfile,
    lineLengthEm: number,
    hyphenAdvances: ReadonlyMap<number, number> = new Map(),
  ): JapaneseParagraph => {
    const prefixEm = JapaneseParagraph.prefixAdvances(
      characters.map(({ boxAdvanceEm }) => boxAdvanceEm),
    );
    const nextVisible = Array.from<number>({ length: characters.length + 1 }).fill(
      characters.length,
    );
    const previousVisible: Array<number | undefined> = Array.from({
      length: characters.length + 1,
    });
    for (let index = characters.length - 1; index >= 0; index -= 1) {
      nextVisible[index] =
        characters[index]?.sourceGap === true
          ? (nextVisible[index + 1] ?? characters.length)
          : index;
    }
    for (let end = 1; end <= characters.length; end += 1) {
      previousVisible[end] =
        characters[end - 1]?.sourceGap === true ? previousVisible[end - 1] : end - 1;
    }
    const edges = characters.map(({ characterClass, effectiveClass }) => ({
      paragraphHead: profile.lineStartSpacing(effectiveClass, "paragraph-start"),
      turnedHead: profile.lineStartSpacing(effectiveClass, "turned-over"),
      end: profile.lineEndSpacing(effectiveClass),
      sourceMid: profile.spacingCharacter(characterClass, "mid-line"),
      sourceEdge: profile.spacingCharacter(characterClass, "line-edge"),
      canHang: profile.canHang(effectiveClass),
    }));
    // 行頭と行末のアキ、ぶら下げで版面の外に出る約物は候補行ごとに変わるので、まとめて余裕として見込む。
    const minimumPrefixEm = JapaneseParagraph.prefixAdvances(
      characters.map(({ boxAdvanceEm }, index) => {
        const spacing = boundaries[index]?.spacing;
        return boxAdvanceEm + (spacing?.naturalWidthEm ?? 0) - (spacing?.shrink?.amountEm ?? 0);
      }),
    );
    const maximumPrefixEm = JapaneseParagraph.prefixAdvances(
      characters.map(({ boxAdvanceEm }, index) =>
        [boundaries[index]?.spacing, edges[index]?.sourceMid].reduce(
          (sum, spacing) =>
            sum + (spacing?.naturalWidthEm ?? 0) + (spacing?.stretch?.amountEm ?? 0),
          boxAdvanceEm,
        ),
      ),
    );
    return {
      elements: characters,
      sizeRange: (start, end) => ({
        minimumEm: (minimumPrefixEm[end] ?? 0) - (minimumPrefixEm[start + 1] ?? 0) - EDGE_SLACK_EM,
        maximumEm:
          (maximumPrefixEm[end] ?? 0) -
          (maximumPrefixEm[start] ?? 0) +
          (hyphenAdvances.get(end) ?? 0) +
          EDGE_SLACK_EM,
      }),
      resolveCandidate: (start, end, metrics) => {
        const contentStart = nextVisible[start] ?? characters.length;
        const values: JapaneseSpacingOpportunity[] = [];
        const head = edges[contentStart];
        const headSpacing = (start === 0 ? head?.paragraphHead : head?.turnedHead) ?? null;
        if (headSpacing !== null)
          values.push({
            slot: { kind: "gap", boundary: contentStart },
            spacing: headSpacing,
            absorbsPrecedingEm: 0,
          });
        for (let index = contentStart; index < end; index += 1) {
          if (characters[index]?.sourceGap === true) continue;
          const edge = edges[index];
          const spacing =
            (index === contentStart || index === end - 1 ? edge?.sourceEdge : edge?.sourceMid) ??
            null;
          if (spacing !== null)
            values.push({ slot: { kind: "character", index }, spacing, absorbsPrecedingEm: 0 });
        }
        const finalSlots = [];
        for (let boundary = contentStart + 1; boundary < end; boundary += 1) {
          const rule = boundaries[boundary];
          if (rule?.spacing === undefined || rule.spacing === null) continue;
          const slot = { kind: "gap", boundary } as const;
          values.push({ slot, spacing: rule.spacing, absorbsPrecedingEm: 0 });
          if (rule.finalStretch) finalSlots.push(slot);
        }
        const tail = edges[end - 1]?.end ?? null;
        if (tail !== null)
          values.push({
            slot: { kind: "gap", boundary: end },
            spacing: tail.spacing,
            absorbsPrecedingEm: tail.absorbsPrecedingEm,
          });
        const lastVisible = previousVisible[end];
        for (const extra of metrics?.extraSpacings ?? []) {
          const index = values.findIndex(
            ({ slot }) => slot.kind === "gap" && slot.boundary === extra.boundary,
          );
          const existing = values[index];
          if (existing === undefined)
            values.push({
              slot: { kind: "gap", boundary: extra.boundary },
              spacing: { kind: "glue", naturalWidthEm: extra.widthEm },
              absorbsPrecedingEm: 0,
            });
          else
            values[index] = {
              ...existing,
              spacing: {
                ...existing.spacing,
                naturalWidthEm: existing.spacing.naturalWidthEm + extra.widthEm,
              },
            };
        }
        const extraBoxesEm =
          metrics?.boxAdjustments.reduce(
            (sum, box) => sum + box.advanceEm - (characters[box.index]?.boxAdvanceEm ?? 0),
            0,
          ) ?? 0;
        const hyphenAdvanceEm = hyphenAdvances.get(end);
        const terminal = nextVisible[end] === characters.length;
        const resolved = CandidateLine.resolve(
          {
            start,
            contentStart,
            end,
            suppressedIndexes: Array.from(
              { length: contentStart - start },
              (_, index) => start + index,
            ),
            boxesSizeEm:
              (prefixEm[end] ?? 0) -
              (prefixEm[contentStart] ?? 0) +
              extraBoxesEm +
              (hyphenAdvanceEm ?? 0),
            terminal,
            lastVisible,
            lastAdvance:
              lastVisible === undefined
                ? 0
                : (metrics?.boxAdjustments.find((box) => box.index === lastVisible)?.advanceEm ??
                  characters[lastVisible]?.boxAdvanceEm ??
                  0),
            canHang: lastVisible !== undefined && edges[lastVisible]?.canHang === true,
            pairValues: values,
            unitsFor: (direction) => adjustmentUnits(values, direction),
            finalExpansion: { slots: finalSlots, costPerEm: profile.finalStretchCostPerEm },
          },
          lineLengthEm,
        );
        const line = {
          ...resolved,
          ...(terminal && isIsolatedEnding(characters, start, contentStart)
            ? { isolatedEnding: true }
            : {}),
          ...(hyphenAdvanceEm === undefined ? {} : { hyphenAdvanceEm }),
        };
        return metrics === undefined ? line : { ...line, boxAdjustments: metrics.boxAdjustments };
      },
    };
  },
} as const;
