import type { CandidateLine } from "./candidate-line";
import {
  addScore,
  compareScores,
  defaultParagraphEvaluation,
  zeroScore,
} from "./paragraph-evaluation";
import type { ParagraphEvaluation, Score } from "./paragraph-evaluation";

const EPSILON = 1e-9;

export type ParagraphElement = Readonly<{ boxAdvanceEm: number; sourceGap: boolean }>;

type BreakOpportunity =
  | Readonly<{ kind: "allowed"; penalty: number }>
  | Readonly<{ kind: "prohibited" }>;

type BoundaryAt = (leftIndex: number, rightIndex: number) => BreakOpportunity;

const PARAGRAPH_END = { kind: "allowed", penalty: 0 } as const;

type State<Line extends CandidateLine> = Readonly<{
  score: Score;
  fitness: number;
  cursor: number;
  previous: State<Line> | null;
  line: Line | null;
}>;

function skipSourceGaps(atoms: readonly ParagraphElement[], start: number): number {
  let cursor = start;
  while (atoms[cursor]?.sourceGap === true) cursor += 1;
  return cursor;
}

/**
 * `(contentStart, end)` の内側のどこかで終わる短い行が選択肢になりえたかどうか。
 * 最適化処理が検討する長すぎる候補ごとに1回実行されるので、先に境界のリストを作らず、
 * 単純な短絡評価の走査で確かめる。
 */
function hasEarlierBoundary(boundaryAt: BoundaryAt, contentStart: number, end: number): boolean {
  for (let boundary = contentStart + 1; boundary < end; boundary += 1) {
    if (boundaryAt(boundary - 1, boundary).kind === "allowed") return true;
  }
  return false;
}

/**
 * 状態の経路がたどった行末のオフセットを、先頭から順に並べたもの。すべての `State` に持たせず、
 * 必要になった時点で `previous` をたどって組み立てる。
 * そうしないと、試した候補行ごとに経路全体のコピーの費用がかかる。`isBetter` がこれを読むのは、
 * この比較で決着をつけるスコアの完全な同点のときだけだ。改行できる箇所が多く、
 * 最適化処理の探索範囲を埋め尽くす場合でも、同点はまれなので、この遅延による費用は無視できる。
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
  candidateState: State<CandidateLine>,
  current: State<CandidateLine> | undefined,
): boolean {
  if (current === undefined) return true;
  const difference = compareScores(candidateState.score, current.score);
  if (difference !== 0) return difference < 0;
  return compareBreaks(breaksOf(candidateState), breaksOf(current)) < 0;
}

function findBestPath<Line extends CandidateLine>(
  atoms: readonly ParagraphElement[],
  lineLengthEm: number,
  resolveCandidate: (start: number, end: number, cursor: number) => Line | undefined,
  boundaryAt: BoundaryAt,
  evaluation: ParagraphEvaluation,
  recoverOverflow: boolean,
): Readonly<{ terminal: State<Line> | undefined; prunedOverflow: boolean }> {
  let prunedOverflow = false;
  const stateKey = (cursor: number, fitness: number) => `${cursor}:${fitness}`;
  const states = new Map<number, Map<string, State<Line>>>([
    [
      0,
      new Map([
        [
          stateKey(0, 0),
          {
            score: zeroScore,
            fitness: 0,
            cursor: 0,
            previous: null,
            line: null,
          },
        ],
      ]),
    ],
  ]);

  for (let start = 0; start < atoms.length; start += 1) {
    const activeStates = states.get(start);
    if (activeStates === undefined) continue;
    const contentStart = skipSourceGaps(atoms, start);
    if (contentStart === atoms.length) {
      const terminalStates = states.get(atoms.length) ?? new Map<string, State<Line>>();
      for (const state of activeStates.values()) {
        const key = stateKey(state.cursor, state.fitness);
        const current = terminalStates.get(key);
        if (isBetter(state, current)) terminalStates.set(key, state);
      }
      states.set(atoms.length, terminalStates);
      continue;
    }

    // 続く行があるかどうかで幾何は変わりうるが、収まり具合は変わらない。
    // 段落全体の密なグラフではなく、拒否した候補も含めて、この開始位置の探索範囲だけを保持する。
    const candidatesByEnd = new Map<string, Line | undefined>();
    for (const state of activeStates.values()) {
      let minimumSizeEm = 0;
      for (let end = contentStart + 1; end <= atoms.length; end += 1) {
        minimumSizeEm += atoms[end - 1]?.boxAdvanceEm ?? 0;
        if (atoms[end - 1]?.sourceGap === true) continue;
        const right = skipSourceGaps(atoms, end);
        const boundary = right < atoms.length ? boundaryAt(end - 1, right) : PARAGRAPH_END;
        if (boundary.kind === "prohibited") continue;

        const candidateKey = `${end}:${state.cursor}`;
        let line = candidatesByEnd.get(candidateKey);
        if (!candidatesByEnd.has(candidateKey)) {
          line = resolveCandidate(start, end, state.cursor);
          candidatesByEnd.set(candidateKey, line);
        }
        if (line === undefined) {
          if (minimumSizeEm > lineLengthEm * 2 && end > contentStart + 1) break;
          continue;
        }
        if (
          !recoverOverflow &&
          line.break.kind === "forced" &&
          line.inlineSizeEm > lineLengthEm + EPSILON &&
          hasEarlierBoundary(boundaryAt, contentStart, end)
        ) {
          prunedOverflow = true;
          if (line.inlineSizeEm > lineLengthEm * 2 && end > contentStart + 1) break;
          continue;
        }
        const lineScore = evaluation.scoreFor(line, state.fitness, boundary.penalty);
        const nextState: State<Line> = {
          score: addScore(state.score, lineScore.score),
          fitness: lineScore.fitness,
          cursor: line.nextCursor ?? 0,
          previous: state,
          line,
        };
        const statesAtEnd = states.get(end) ?? new Map<string, State<Line>>();
        const nextKey = stateKey(nextState.cursor, nextState.fitness);
        if (isBetter(nextState, statesAtEnd.get(nextKey))) {
          statesAtEnd.set(nextKey, nextState);
          states.set(end, statesAtEnd);
        }

        if (
          line.inlineSizeEm > lineLengthEm * 2 &&
          line.break.kind === "forced" &&
          end > contentStart + 1
        ) {
          break;
        }
      }
    }
  }

  const terminal = [...(states.get(atoms.length)?.values() ?? [])].reduce<State<Line> | undefined>(
    (best, state) => (isBetter(state, best) ? state : best),
    undefined,
  );
  return { terminal, prunedOverflow };
}

export function layoutParagraph<Line extends CandidateLine>(
  atoms: readonly ParagraphElement[],
  lineLengthEm: number,
  resolveCandidate: (start: number, end: number, cursor: number) => Line | undefined,
  boundaryAt: BoundaryAt,
  evaluation: ParagraphEvaluation = defaultParagraphEvaluation,
): Line[] {
  if (atoms.length === 0) return [];
  const preferred = findBestPath(
    atoms,
    lineLengthEm,
    resolveCandidate,
    boundaryAt,
    evaluation,
    false,
  );
  // 禁則上の改行位置でも、行候補が配置できない場合や後続行へつながらない場合がある。
  // 通常の候補で段落を組めないときに限り、途中の合法な改行を越えるはみ出しを許容する。
  const terminal =
    preferred.terminal ??
    (preferred.prunedOverflow
      ? findBestPath(atoms, lineLengthEm, resolveCandidate, boundaryAt, evaluation, true).terminal
      : undefined);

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
