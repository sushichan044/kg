import type { MeasuredAtom } from "./measure-paragraph";

/**
 * 1行に収まらない URL や長いダーシの内側で、行を分けてよい境界。
 * 分けなければ版面からはみ出すので、まとまりを保つ規則より優先する。
 */
function interiorBoundaries(
  atoms: readonly MeasuredAtom[],
  bindsAsSequence: (left: number, right: number) => boolean,
  lineLengthEm: number,
): ReadonlySet<number> {
  const boundaries = new Set<number>();
  let start = 0;
  let sizeEm = 0;
  for (const [index, atom] of atoms.entries()) {
    sizeEm += atom.boxAdvanceEm;
    const next = atoms[index + 1];
    if (
      next !== undefined &&
      (next.runIndex === atom.runIndex || bindsAsSequence(index, index + 1))
    )
      continue;
    if (sizeEm > lineLengthEm) {
      for (let boundary = start + 1; boundary <= index; boundary += 1) {
        const cluster = atoms[boundary]?.clusterRange ?? null;
        // 合字は一つの字形なので、その途中では分けられない。
        if (
          cluster === null ||
          cluster.graphemes.start === atoms[boundary]?.grapheme.range.graphemes.start
        )
          boundaries.add(boundary);
      }
    }
    start = index + 1;
    sizeEm = 0;
  }
  return boundaries;
}

export const OversizedUnit = { interiorBoundaries } as const;
