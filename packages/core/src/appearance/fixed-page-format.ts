import { A5_PAGE_FORMAT } from "./a5-page-format";
import { A6_PAGE_FORMAT } from "./a6-page-format";
import type { PaperSizeId } from "./paper-size-id";

/**
 * 字詰め、行数、文字サイズ、余白まで決まっている判型。
 */
export type FixedPageFormat = typeof A5_PAGE_FORMAT | typeof A6_PAGE_FORMAT;

const FIXED_PAGE_FORMATS: Readonly<Partial<Record<PaperSizeId, FixedPageFormat>>> = {
  a5: A5_PAGE_FORMAT,
  a6: A6_PAGE_FORMAT,
};

export const FixedPageFormat = {
  /**
   * 決まった判型。版面を自由に決められる用紙サイズでは `null` になる。
   */
  of: (paperSize: PaperSizeId): FixedPageFormat | null => FIXED_PAGE_FORMATS[paperSize] ?? null,
} as const;
