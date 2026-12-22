import { characterClass } from "../../internal/japanese-brackets";
import { isSentenceEndingMark, TATE_CHU_YOKO_MARKS } from "../../internal/japanese-punctuation";
import type { ParsedGrapheme } from "../../parser/parsed-grapheme";
import { ManuscriptRange } from "../../range/manuscript-range";
import type { PresentationKind } from "../presentation-kind";

const ASCII_ALPHANUMERIC = /^[A-Za-z0-9]$/u;
/**
 * 記号を含んだまま、ひとまとまりで横倒しにする半角の数と名前。
 *
 * - `3.14`、`1,000`、`12:30`、`3-5`、`12/22` のように、区切りでつながった数
 * - `$100`、`¥1,000` のように、通貨記号の付いた数
 * - `C++`、`F#` のように、記号で終わる名前
 */
const ASCII_UNIT =
  /^(?:[$¥£€][0-9]+(?:[.,][0-9]+)*|[0-9]+(?:[.,:/-][0-9]+)+|[A-Za-z][A-Za-z0-9]*(?:\+{1,2}|#)(?![A-Za-z0-9]))/u;
const ASCII_UNIT_CHARACTER = /^[A-Za-z0-9$¥£€.,:/+#-]$/u;
const ASCII_TWO_DIGITS = /^[0-9]{2}$/u;
const UPRIGHT_LATIN_ABBREVIATION = /^(?:[A-Z]+|[A-Z][a-z]{1,2})$/u;
const TATE_CHU_YOKO_MARK = new RegExp(`^[${characterClass(TATE_CHU_YOKO_MARKS)}]$`, "u");
const FULLWIDTH_ALPHANUMERIC = /^[Ａ-Ｚａ-ｚ０-９]$/u;
const ASCII_TEXT = /^[ -~]$/u;
const ASCII_WORD = /^[!-~]$/u;
const WESTERN_CONTEXT = /[A-Za-z0-9][^A-Za-z0-9]+[A-Za-z0-9]/u;

export type CompositionRun = Readonly<{
  range: ManuscriptRange;
  presentation: PresentationKind;
  members: readonly ParsedGrapheme[];
}>;

function stretchEnd(graphemes: readonly ParsedGrapheme[], start: number, pattern: RegExp): number {
  let end = start + 1;
  while (pattern.test(graphemes[end]?.value ?? "")) end += 1;
  return end;
}

function presentationOf(text: string): PresentationKind {
  if (ASCII_ALPHANUMERIC.test(text[0] ?? "")) {
    if (ASCII_TWO_DIGITS.test(text)) return "tate-chu-yoko";
    return text.length === 1 || UPRIGHT_LATIN_ABBREVIATION.test(text) ? "upright" : "sideways";
  }
  return FULLWIDTH_ALPHANUMERIC.test(text) ? "upright" : "mixed";
}

/**
 * `start` から始まる `ASCII_UNIT` の終わり。当てはまらなければ `start` を返す。
 */
function asciiUnitEnd(graphemes: readonly ParsedGrapheme[], start: number): number {
  let end = start;
  while (ASCII_UNIT_CHARACTER.test(graphemes[end]?.value ?? "")) end += 1;
  const text = graphemes
    .slice(start, end)
    .map(({ value }) => value)
    .join("");
  return start + (ASCII_UNIT.exec(text)?.[0].length ?? 0);
}

/**
 * 文全体にわたる表示方法を認識しつつ、単語は個別の行分割の単位として保つ。
 * 単独のピリオド付き略語は、従来どおりトークンごとの表示方法を保つ。
 */
function recognizeText(graphemes: readonly ParsedGrapheme[]): CompositionRun[] {
  const runs: CompositionRun[] = [];
  const push = (members: readonly ParsedGrapheme[], presentation: PresentationKind) => {
    const range = ManuscriptRange.merge(members.map((member) => member.range));
    if (range !== null) runs.push({ range, presentation, members });
  };
  let cursor = 0;
  let checkedThrough = 0;
  while (cursor < graphemes.length) {
    const first = graphemes[cursor];
    if (first === undefined) break;
    if (cursor >= checkedThrough && ASCII_TEXT.test(first.value)) {
      const contextEnd = stretchEnd(graphemes, cursor, ASCII_TEXT);
      checkedThrough = contextEnd;
      const text = graphemes
        .slice(cursor, contextEnd)
        .map(({ value }) => value)
        .join("");
      const abbreviationParts = text.trim().replace(/\.$/u, "").split(".");
      const standaloneDottedAbbreviation =
        abbreviationParts.length > 1 &&
        abbreviationParts.every((part) => UPRIGHT_LATIN_ABBREVIATION.test(part));
      if (/[A-Za-z]/u.test(text) && WESTERN_CONTEXT.test(text) && !standaloneDottedAbbreviation) {
        // 表示方法は文全体にわたる。行の分割を禁止するのは個々の単語の内側だけだ。
        while (cursor < contextEnd) {
          const end = ASCII_WORD.test(graphemes[cursor]?.value ?? "")
            ? stretchEnd(graphemes, cursor, ASCII_WORD)
            : cursor + 1;
          push(graphemes.slice(cursor, end), "sideways");
          cursor = end;
        }
        continue;
      }
    }
    if (TATE_CHU_YOKO_MARK.test(first.value)) {
      const end = stretchEnd(graphemes, cursor, TATE_CHU_YOKO_MARK);
      const members = graphemes.slice(cursor, end);
      // 4個以上の連続は全体として組み合わせずに残すので、
      // その末尾から2〜3個分を切り出すことはしない。
      if (members.length === 2 || members.length === 3) push(members, "tate-chu-yoko");
      else for (const member of members) push([member], "mixed");
      cursor = end;
      continue;
    }
    // 区切りの前後を別々に組むと、`3.14` の `14` だけが縦中横になり、数の途中で行が分かれる。
    const unitEnd = asciiUnitEnd(graphemes, cursor);
    if (unitEnd > cursor) {
      push(graphemes.slice(cursor, unitEnd), "sideways");
      cursor = unitEnd;
      continue;
    }
    const end = ASCII_ALPHANUMERIC.test(first.value)
      ? stretchEnd(graphemes, cursor, ASCII_ALPHANUMERIC)
      : cursor + 1;
    const members = graphemes.slice(cursor, end);
    push(members, presentationOf(members.map(({ value }) => value).join("")));
    cursor = end;
  }
  return runs;
}

/**
 * 欧文の単語や表示方法のランを認識する前に、設定された記号で分割する。
 */
function recognize(
  graphemes: readonly ParsedGrapheme[],
  additionalSentenceEndingMarks = "",
): CompositionRun[] {
  const runs: CompositionRun[] = [];
  let start = 0;
  for (const [index, grapheme] of graphemes.entries()) {
    if (
      !isSentenceEndingMark(grapheme.value, additionalSentenceEndingMarks) ||
      isSentenceEndingMark(grapheme.value)
    )
      continue;
    runs.push(...recognizeText(graphemes.slice(start, index)));
    runs.push({ range: grapheme.range, members: [grapheme], presentation: "mixed" });
    start = index + 1;
  }
  runs.push(...recognizeText(graphemes.slice(start)));
  return runs;
}

export const CompositionRun = {
  recognize,
} as const;
