import type { CandidateLine } from "./candidate-line";
import { EPSILON } from "./epsilon";
import {
  addScore,
  compareScores,
  defaultParagraphEvaluation,
  ZERO_SCORE,
} from "./paragraph-evaluation";
import type { Density, ParagraphEvaluation, Score } from "./paragraph-evaluation";

export type ParagraphElement = Readonly<{ boxAdvanceEm: number; sourceGap: boolean }>;

/**
 * 候補行を組まずに、アキの調整だけで行長に収まる見込みがあるかを答える。
 * 判定は安全側に倒し、少しでも収まりうる候補は `reachable` とする。
 */
export type LineReach = (start: number, end: number) => "short" | "reachable" | "long";

/**
 * 段落を組むまでに、どこまでの候補行を許すか。前の段階で段落の末尾に届かないときだけ次へ進む。
 *
 * - `bounded`: JLReq 3.8.3 と 3.8.4 の上限内で調整できる行だけを使う。
 * - `expanded`: 上限を超えて空けた行と、ほかに分割位置がないためにはみ出す行も使う。
 * - `overflowing`: 手前に合法な分割位置があっても、はみ出す行を使う。
 */
const SEARCH_STAGES = ["bounded", "expanded", "overflowing"] as const;
type SearchStage = (typeof SEARCH_STAGES)[number];

type State<Line extends CandidateLine> = Readonly<{
  score: Score;
  density: Density;
  cursor: number;
  previous: State<Line> | null;
  line: Line | null;
}>;

type ParagraphSearch<Line extends CandidateLine> = Readonly<{
  atoms: readonly ParagraphElement[];
  lineLengthEm: number;
  resolveCandidate: (start: number, end: number, cursor: number) => Line | undefined;
  boundaryAllowed: (leftIndex: number, rightIndex: number) => boolean;
  reach: LineReach;
  evaluation: ParagraphEvaluation;
}>;

function skipSourceGaps(atoms: readonly ParagraphElement[], start: number): number {
  let cursor = start;
  while (atoms[cursor]?.sourceGap === true) cursor += 1;
  return cursor;
}

/**
 * `(contentStart, end)` の内側のどこかで終わる短い行が選択肢になりえたかどうか。
 */
function hasEarlierBoundary(
  boundaryAllowed: (leftIndex: number, rightIndex: number) => boolean,
  contentStart: number,
  end: number,
): boolean {
  for (let boundary = contentStart + 1; boundary < end; boundary += 1) {
    if (boundaryAllowed(boundary - 1, boundary)) return true;
  }
  return false;
}

/**
 * 経路がたどった行末のオフセットを、先頭から順に並べたもの。スコアが完全に同点のときだけ使うので、
 * すべての `State` に持たせず、必要になった時点で組み立てる。
 */
function breaksOf(state: State<CandidateLine>): number[] {
  const result: number[] = [];
  let cursor: State<CandidateLine> | null = state;
  while (cursor !== null && cursor.line !== null) {
    result.push(cursor.line.end);
    cursor = cursor.previous;
  }
  return result.reverse();
}

function compareBreaks(left: readonly number[], right: readonly number[]): number {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (right[index] ?? 0) - (left[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return left.length - right.length;
}

function isBetter(
  candidate: State<CandidateLine>,
  current: State<CandidateLine> | undefined,
): boolean {
  if (current === undefined) return true;
  const difference = compareScores(candidate.score, current.score);
  if (difference !== 0) return difference < 0;
  return compareBreaks(breaksOf(candidate), breaksOf(current)) < 0;
}

function withinAdjustmentLimits(line: CandidateLine): boolean {
  return line.break.kind !== "forced" && line.finalExpansionBadness === 0;
}

function findBestPath<Line extends CandidateLine>(
  search: ParagraphSearch<Line>,
  stage: SearchStage,
): State<Line> | undefined {
  const { atoms, lineLengthEm, boundaryAllowed, reach, evaluation } = search;
  const states = Array.from<Map<string, State<Line>> | undefined>({ length: atoms.length + 1 });
  const offer = (end: number, state: State<Line>): void => {
    const statesAtEnd = states[end] ?? new Map<string, State<Line>>();
    const key = `${state.cursor}:${state.density}`;
    if (isBetter(state, statesAtEnd.get(key))) statesAtEnd.set(key, state);
    states[end] = statesAtEnd;
  };
  offer(0, { score: ZERO_SCORE, density: 0, cursor: 0, previous: null, line: null });

  for (let start = 0; start < atoms.length; start += 1) {
    const activeStates = states[start];
    if (activeStates === undefined) continue;
    const contentStart = skipSourceGaps(atoms, start);
    if (contentStart === atoms.length) {
      for (const state of activeStates.values()) offer(atoms.length, state);
      continue;
    }

    const resolveCandidate = memoizedFrom(start, search.resolveCandidate);
    for (const state of activeStates.values()) {
      let minimumSizeEm = 0;
      for (let end = contentStart + 1; end <= atoms.length; end += 1) {
        minimumSizeEm += atoms[end - 1]?.boxAdvanceEm ?? 0;
        if (atoms[end - 1]?.sourceGap === true) continue;
        const next = skipSourceGaps(atoms, end);
        const terminal = next === atoms.length;
        if (!terminal && !boundaryAllowed(end - 1, next)) continue;
        if (stage === "bounded") {
          const reached = reach(start, end);
          if (reached === "long") break;
          if (reached === "short" && !terminal) continue;
        }

        const oversized = end > contentStart + 1;
        const line = resolveCandidate(end, state.cursor);
        if (line === undefined) {
          if (minimumSizeEm > lineLengthEm * 2 && oversized) break;
          continue;
        }
        const overflowing =
          line.break.kind === "forced" && line.inlineSizeEm > lineLengthEm + EPSILON;
        const exhausted = overflowing && line.inlineSizeEm > lineLengthEm * 2 && oversized;
        const accepted =
          stage === "bounded"
            ? withinAdjustmentLimits(line)
            : stage === "overflowing" ||
              !overflowing ||
              !hasEarlierBoundary(boundaryAllowed, contentStart, end);
        if (accepted) {
          const evaluated = evaluation.scoreFor(line, state.density);
          offer(end, {
            score: addScore(state.score, evaluated.score),
            density: evaluated.density,
            cursor: line.nextCursor ?? 0,
            previous: state,
            line,
          });
        }
        if (exhausted) break;
      }
    }
  }

  return [...(states[atoms.length]?.values() ?? [])].reduce<State<Line> | undefined>(
    (best, state) => (isBetter(state, best) ? state : best),
    undefined,
  );
}

/**
 * 同じ行頭から始まる候補行は、続きの読みの位置が同じなら何度でも同じ結果になる。
 * 行頭を過ぎた候補は読み返さないので、行頭ごとに作って捨てる。段落全体で持つと、長い段落では採用しなかった候補だけで数 GB になる。
 */
function memoizedFrom<Line>(
  start: number,
  resolve: (start: number, end: number, cursor: number) => Line | undefined,
): (end: number, cursor: number) => Line | undefined {
  const resolved = new Map<string, Line | undefined>();
  return (end, cursor) => {
    const key = `${end}:${cursor}`;
    if (resolved.has(key)) return resolved.get(key);
    const line = resolve(start, end, cursor);
    resolved.set(key, line);
    return line;
  };
}

export function layoutParagraph<Line extends CandidateLine>(
  atoms: readonly ParagraphElement[],
  lineLengthEm: number,
  resolveCandidate: (start: number, end: number, cursor: number) => Line | undefined,
  boundaryAllowed: (leftIndex: number, rightIndex: number) => boolean,
  reach: LineReach = () => "reachable",
  evaluation: ParagraphEvaluation = defaultParagraphEvaluation,
): Line[] {
  if (atoms.length === 0) return [];
  const search = {
    atoms,
    lineLengthEm,
    resolveCandidate,
    boundaryAllowed,
    reach,
    evaluation,
  };
  let terminal: State<Line> | undefined;
  for (const stage of SEARCH_STAGES) {
    terminal = findBestPath(search, stage);
    if (terminal !== undefined) break;
  }

  const lines: Line[] = [];
  let cursor = terminal ?? null;
  while (cursor !== null && cursor.line !== null) {
    lines.push(cursor.line);
    cursor = cursor.previous;
  }
  lines.reverse();
  const last = lines.at(-1);
  if (last !== undefined && last.end < atoms.length) {
    lines[lines.length - 1] = {
      ...last,
      suppressedIndexes: [
        ...last.suppressedIndexes,
        ...Array.from({ length: atoms.length - last.end }, (_, index) => last.end + index),
      ],
    };
  }
  return lines;
}
