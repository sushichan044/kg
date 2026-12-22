import type { CandidateLine } from "./candidate-line";
import { EPSILON } from "./epsilon";

/**
 * 段落全体で合計して、先頭から順に比べる値。
 *
 * - `forcedLines`: 行長に揃えられない行の数。
 * - `excess`: JLReq 3.8.4 の上限を超えて空けた量の3乗和。3乗にして、避けられない超過を1行に集めない。
 * - `demerits`: 上限内で組んだ行の見た目の無理。
 *
 * 前の二つは規則を守れたかどうかなので、どれだけ見た目が良くても埋め合わせられない。
 */
export type Score = Readonly<{ forcedLines: number; excess: number; demerits: number }>;

export const ZERO_SCORE: Score = { forcedLines: 0, excess: 0, demerits: 0 };

/**
 * 行の詰まり具合。隣り合う行の差を比べられるように、詰めた行を負、空けた行を正とする。
 */
export type Density = -1 | 0 | 1 | 2;

export type ParagraphEvaluation = Readonly<{
  scoreFor: (
    line: CandidateLine,
    previousDensity: Density,
  ) => Readonly<{ score: Score; density: Density }>;
}>;

/**
 * 見た目の無理を、軽く詰めた1行を1とする重みで表す。
 *
 * `adjusted` は、調整した行そのものの重み。同じくらい軽い調整なら、詰める、ぶら下げる、空ける、の順に選ぶ。
 * `severity` は、調整可能量を使い切った行に加える重み。使った割合の2乗に比例するので、
 * 1行のアキを使い切るより、数行を軽く調整する方が軽くなる。
 *
 * 27字詰めでは、読点のアキを1か所詰め切った行が、1字分を行全体に散らして空けた行より重く、
 * 2字分を散らした行より軽くなる。空けた行は字間がすべて動くので、詰めた行より急に重くする。
 */
const WEIGHTS = {
  adjusted: { shrunk: 1, hanging: 2, stretched: 3 },
  severity: { shrunk: 3, stretched: 16 },
  // JLReq 3.5.3。避けるために、自然に収まっていた行を空けたり、アキを詰め切ったりするほどではない。
  isolatedEnding: 1.75,
  // 単語を分けると読みにくいので、行のアキが目に付くほど空くときだけ分ける。
  hyphenated: 5,
  // 詰まった行と空いた行が隣り合うと、どちらの行の調整も目に付く。
  densityChange: 2,
} as const;

/**
 * 調整可能量のうち、この割合を超えて使った行は、前後の行と詰まり具合が違って見えるとみなす。
 */
const NOTICEABLE_RATIO = 0.5;

function densityOf(line: CandidateLine): Density {
  const ratio = line.deformationRatio;
  if (line.break.kind === "shrunk") return ratio > NOTICEABLE_RATIO + EPSILON ? -1 : 0;
  if (line.break.kind !== "stretched" || ratio <= NOTICEABLE_RATIO + EPSILON) return 0;
  return ratio > 1 + EPSILON ? 2 : 1;
}

function adjustmentDemerits(line: CandidateLine): number {
  switch (line.break.kind) {
    case "shrunk": {
      // 行末の見えないアキだけを詰めた行は、自然に収まった行と見分けが付かない。
      return line.deformationCost > EPSILON
        ? WEIGHTS.adjusted.shrunk + WEIGHTS.severity.shrunk * line.deformationRatio ** 2
        : 0;
    }
    case "stretched": {
      // 上限を超えた分は `excess` が数える。
      return (
        WEIGHTS.adjusted.stretched +
        WEIGHTS.severity.stretched * Math.min(1, line.deformationRatio) ** 2
      );
    }
    case "hanging": {
      return WEIGHTS.adjusted.hanging;
    }
    case "natural":
    case "paragraph-end":
    case "forced": {
      return 0;
    }
    default: {
      return line.break satisfies never;
    }
  }
}

function scoreFor(
  line: CandidateLine,
  previousDensity: Density,
): Readonly<{ score: Score; density: Density }> {
  const density = densityOf(line);
  return {
    score: {
      forcedLines: line.break.kind === "forced" ? 1 : 0,
      excess: line.finalExpansionBadness,
      demerits:
        adjustmentDemerits(line) +
        (line.isolatedEnding === true ? WEIGHTS.isolatedEnding : 0) +
        (line.hyphenAdvanceEm === undefined ? 0 : WEIGHTS.hyphenated) +
        (Math.abs(previousDensity - density) > 1 ? WEIGHTS.densityChange : 0),
    },
    density,
  };
}

export function addScore(left: Score, right: Score): Score {
  return {
    forcedLines: left.forcedLines + right.forcedLines,
    excess: left.excess + right.excess,
    demerits: left.demerits + right.demerits,
  };
}

export function compareScores(left: Score, right: Score): number {
  // 3乗の超過は全角単位で比べ、許容誤差が小さな空け量を隠さないようにする。
  const differences = [
    left.forcedLines - right.forcedLines,
    Math.cbrt(left.excess) - Math.cbrt(right.excess),
    left.demerits - right.demerits,
  ];
  return differences.find((difference) => Math.abs(difference) > EPSILON) ?? 0;
}

export const defaultParagraphEvaluation: ParagraphEvaluation = { scoreFor };
