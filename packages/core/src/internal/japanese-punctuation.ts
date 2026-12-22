/**
 * JLReq の cl-04（区切り約物）は全角を占める。
 * Unicode の East Asian Width が neutral である複合約物も含む。
 */
const DIVIDING_PUNCTUATION = "！？‼⁇⁈⁉";

/**
 * 短い連なりを 1 つの縦中横のこまとして組む約物。`！？` は `⁉` として読む。
 */
export const TATE_CHU_YOKO_MARKS = "!?！？";

/**
 * 縦中横を横に組むときの文字列。全角の約物は対応する半角の字に替える。
 *
 * 全角の字形を並べたまま全角 1 字分に縮めると、字も線も 1/2 や 1/3 に細くなるためだ
 * SEE: https://drafts.csswg.org/css-writing-modes-4/#text-combine-fullwidth
 */
export function tateChuYokoHorizontalText(text: string): string {
  return text.replaceAll("！", "!").replaceAll("？", "?");
}

/**
 * 縦組で描く文字列。横組専用のダブル引用符を、縦組で使うダブルミニュートに替える。
 *
 * SEE: https://www.w3.org/TR/jlreq/#cl-01
 */
export function verticalText(text: string): string {
  return text.replaceAll("“", "〝").replaceAll("”", "〟");
}

export const SENTENCE_ENDING_MARKS = `${DIVIDING_PUNCTUATION}♡♪☆`;
export const validAdditionalSentenceEndingMarks = (value: string): boolean =>
  /^[\p{S}]*$/u.test(value);

/**
 * 書記素 1 つ分の記号に一致する。テキスト用または絵文字用の字形選択子も許す。
 */
export function isSentenceEndingMark(grapheme: string, additionalMarks = ""): boolean {
  const symbol = grapheme.replace(/\p{Variation_Selector}/gu, "");
  return /^.$/u.test(symbol) && (SENTENCE_ENDING_MARKS + additionalMarks).includes(symbol);
}
