const JAPANESE_BEFORE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々〆ヵヶ！？]$/u;
const JAPANESE_AFTER = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々〆ヵヶ！？]/u;

/**
 * 範囲のどちらかの隣に、和文の文字があるかどうか。
 */
export function isBesideJapanese(text: string, start: number, end: number): boolean {
  // 隣の 1 文字だけを見るので、BMP 外の文字が占める 2 単位分を切り出せば足りる
  return (
    JAPANESE_BEFORE.test(text.slice(Math.max(start - 2, 0), start)) ||
    JAPANESE_AFTER.test(text.slice(end, end + 2))
  );
}

const JAPANESE_FORMS: Readonly<Record<string, string>> = {
  ",": "、",
  ".": "。",
  "｡": "。",
  "､": "、",
  "｢": "「",
  "｣": "」",
};

// ASCII の記号と、対応する全角の記号との、符号位置の差
const FULLWIDTH_OFFSET = 0xfee0;

/**
 * 半角の約物を、和文で使う全角の約物に置き換える。
 */
export function toFullwidth(text: string): string {
  return Array.from(
    text,
    (character) =>
      JAPANESE_FORMS[character] ??
      String.fromCodePoint((character.codePointAt(0) ?? 0) + FULLWIDTH_OFFSET),
  ).join("");
}
