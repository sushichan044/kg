import createHyphenator from "hyphen";
import patterns from "hyphen/patterns/en-us.js";

const SOFT_HYPHEN = "\u00AD";
const MIN_WORD_LENGTH = 5;
/**
 * 次の行に送る側に残す、最小の字数。辞書が保証するのは2字までなので、英語の慣習に合わせて3字にする。
 */
const MIN_TURNED_OVER_LENGTH = 3;

/**
 * 前後に約物だけが付いた単語。URL や型番のように記号や数字が混ざるものは、音節で分けると読み違える。
 */
const WORD = /^["'([“‘]*(?<word>[A-Za-z]+)["')\]”’.,!?;:…]*$/u;
/**
 * 略語（`UNESCO`）や、途中に大文字がある名前（`JavaScript`）を除いた綴り。
 */
const HYPHENATABLE = /^[A-Za-z][a-z]+$/u;

const hyphenate = createHyphenator(patterns, {
  hyphenChar: SOFT_HYPHEN,
  minWordLength: MIN_WORD_LENGTH,
});

function pointsOf(word: string): number[] {
  if (word.length < MIN_WORD_LENGTH || !HYPHENATABLE.test(word)) return [];
  const hyphenated = hyphenate(word);
  // 型の上では非同期の結果もありうるが、同期で作ったので文字列になる
  if (typeof hyphenated !== "string") return [];
  const points: number[] = [];
  let offset = 0;
  for (const syllable of hyphenated.split(SOFT_HYPHEN).slice(0, -1)) {
    offset += syllable.length;
    if (word.length - offset >= MIN_TURNED_OVER_LENGTH) points.push(offset);
  }
  return points;
}

export const Hyphenation = {
  /**
   * 行末に補って描くハイフン。
   */
  mark: "-",
  /**
   * 欧文の中で、ハイフンを補って行を分けてよい位置。直後の字の UTF-16 オフセットで表す。
   */
  points: (text: string): ReadonlySet<number> => {
    const points = new Set<number>();
    for (const { 0: token, index } of text.matchAll(/\S+/gu)) {
      const word = WORD.exec(token)?.groups?.["word"];
      if (word === undefined) continue;
      const start = index + token.indexOf(word);
      for (const point of pointsOf(word)) points.add(start + point);
    }
    return points;
  },
} as const;
