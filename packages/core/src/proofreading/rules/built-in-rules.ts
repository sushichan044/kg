import { consistentKanjiOpeningRule } from "./consistent-kanji-opening";
import { consistentLatinWidthRule } from "./consistent-latin-width";
import { consistentNumeralWidthRule } from "./consistent-numeral-width";
import { dashRule } from "./dash";
import { ellipsisCharacterRule } from "./ellipsis-character";
import { evenEllipsisRule } from "./even-ellipsis";
import { fullwidthJapanesePunctuationRule } from "./fullwidth-japanese-punctuation";
import { maxArabicNumeralDigitsRule } from "./max-arabic-numeral-digits";
import { minusBeforeNumberRule } from "./minus-before-number";
import { noConsecutiveInterpunctRule } from "./no-consecutive-interpunct";
import { noConsecutivePunctuationRule } from "./no-consecutive-punctuation";
import { noHalfwidthNearJapaneseRule } from "./no-halfwidth-near-japanese";
import { paragraphOpeningRule } from "./paragraph-opening";
import { punctuationBeforeClosingQuoteRule } from "./punctuation-before-closing-quote";
import { spaceAfterQuestionOrExclamationRule } from "./space-after-question-or-exclamation";
import { variantCharacterRule } from "./variant-character";

/**
 * 名前空間 `kg` のルール。設定では `kg/ルール名` で指定する。
 */
export const builtInRules = {
  "paragraph-opening": paragraphOpeningRule,
  "punctuation-before-closing-quote": punctuationBeforeClosingQuoteRule,
  "space-after-question-or-exclamation": spaceAfterQuestionOrExclamationRule,
  "even-ellipsis": evenEllipsisRule,
  dash: dashRule,
  "ellipsis-character": ellipsisCharacterRule,
  "no-consecutive-punctuation": noConsecutivePunctuationRule,
  "no-consecutive-interpunct": noConsecutiveInterpunctRule,
  "minus-before-number": minusBeforeNumberRule,
  "max-arabic-numeral-digits": maxArabicNumeralDigitsRule,
  "fullwidth-japanese-punctuation": fullwidthJapanesePunctuationRule,
  "no-halfwidth-near-japanese": noHalfwidthNearJapaneseRule,
  "variant-character": variantCharacterRule,
  "consistent-numeral-width": consistentNumeralWidthRule,
  "consistent-latin-width": consistentLatinWidthRule,
  "consistent-kanji-opening": consistentKanjiOpeningRule,
} as const;
