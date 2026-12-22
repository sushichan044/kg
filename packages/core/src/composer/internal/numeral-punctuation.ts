const KANJI_DIGIT = /^[〇零一二三四五六七八九]$/u;
const FULLWIDTH_DIGIT = /^[０-９]$/u;
const DIGIT_ORDERS = ["一二三四五六七八九", "１２３４５６７８９"];
const DECIMAL_POINTS = new Set("・．");
const COMMAS = new Set("、，");
/**
 * `一` で終わる語をつくる字。`唯一、二人は` の `一` は数ではない。
 */
const WORDS_ENDING_IN_ONE = new Set("唯万同統均単専随画逐第");

function isDigit(value: string | undefined): boolean {
  return value !== undefined && (KANJI_DIGIT.test(value) || FULLWIDTH_DIGIT.test(value));
}

function digitsFrom(values: readonly string[], start: number, step: 1 | -1): number {
  let count = 0;
  while (isDigit(values[start + count * step])) count += 1;
  return count;
}

/**
 * `二、三人` のように、続く二つの数で概数を表す読点かどうか。
 * `一、二、三` のような列挙は、文の区切りと同じアキを残す。
 */
function isApproximation(values: readonly string[], comma: number): boolean {
  const left = values[comma - 1] ?? "";
  const right = values[comma + 1] ?? "";
  return (
    DIGIT_ORDERS.some(
      (order) => order.includes(left) && order.indexOf(right) === order.indexOf(left) + 1,
    ) &&
    digitsFrom(values, comma - 1, -1) === 1 &&
    digitsFrom(values, comma + 1, 1) === 1 &&
    !(left === "一" && WORDS_ENDING_IN_ONE.has(values[comma - 2] ?? "")) &&
    !(COMMAS.has(values[comma - 2] ?? "") && isDigit(values[comma - 3])) &&
    !(COMMAS.has(values[comma + 2] ?? "") && isDigit(values[comma + 3]))
  );
}

/**
 * `一、二〇〇` のように、三桁ごとの位取りを示す読点かどうか。
 */
function isDigitGrouping(values: readonly string[], comma: number): boolean {
  const leading = digitsFrom(values, comma - 1, -1);
  return leading >= 1 && leading <= 3 && digitsFrom(values, comma + 1, 1) === 3;
}

export const NumeralPunctuation = {
  /**
   * 漢数字の並びの中で、文の区切りではなく数の一部になっている読点と中点の位置。
   * 縦組では、位取りと概数の読点、小数点の中点をベタ組にする（JLReq 3.1.3）。
   * 正立で組む全角のアラビア数字も、漢数字と同じ読み方をするので同じに扱う。
   */
  collect: (values: readonly string[]): ReadonlySet<number> => {
    const indexes = new Set<number>();
    for (const [index, value] of values.entries()) {
      if (!isDigit(values[index - 1]) || !isDigit(values[index + 1])) continue;
      if (
        DECIMAL_POINTS.has(value) ||
        (COMMAS.has(value) && (isApproximation(values, index) || isDigitGrouping(values, index)))
      )
        indexes.add(index);
    }
    return indexes;
  },
  /**
   * 隣り合う全角のアラビア数字。`１２月` を `１` と `２月` に分けると別の数に読める。
   */
  joinsDigits: (left: string, right: string): boolean =>
    FULLWIDTH_DIGIT.test(left) && FULLWIDTH_DIGIT.test(right),
} as const;
