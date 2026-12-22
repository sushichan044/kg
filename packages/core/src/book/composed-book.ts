import type { ManuscriptGeometry } from "../composer/manuscript-geometry";
import type { NovelComposedManuscript } from "../composer/novel-composer";
import type { NovelLine } from "../composer/novel-line";
import type { BookOutline } from "./book-outline";
import type { BookSettings } from "./book-settings";

/**
 * 組んだ書き出しや扉の 1 行。
 */
export type ComposedOpeningLine = Readonly<{
  /**
   * 位置は `OpeningLine.text` の中で数え、長さの単位は拡大した文字の 1 字分
   */
  line: NovelLine;
  scale: number;
  /**
   * 版面の天から行頭までの距離。単位は本文の 1 字分
   */
  inlineOffsetEm: number;
  /**
   * 版面の右端から行の右端までの距離。単位は本文の 1 字分
   */
  blockOffsetEm: number;
}>;

/**
 * 段抜きで置く題や著者名。部分の最初のページにある。
 */
export type ComposedOpening = Readonly<{
  /**
   * どの段でも空けてある本文の行の範囲
   */
  reserved: Readonly<{ start: number; end: number }>;
  lines: readonly ComposedOpeningLine[];
}>;

export type ComposedBookPart =
  | Readonly<{ kind: "title-page"; opening: ComposedOpening }>
  | Readonly<{
      kind: "section";
      composed: NovelComposedManuscript;
      opening: ComposedOpening | null;
    }>;

/**
 * 本の 1 ページ。`content.page` は、その部分の中で 0 から数えたページの位置。
 */
export type BookPage = Readonly<{
  number: number;
  side: "left" | "right";
  content: Readonly<{ kind: "part"; part: number; page: number }> | Readonly<{ kind: "blank" }>;
  runningHead: string | null;
  folio: string | null;
}>;

export type ComposedBook = Readonly<{
  outline: BookOutline;
  settings: BookSettings;
  geometry: ManuscriptGeometry;
  /**
   * `outline.parts` と同じ並び
   */
  parts: readonly ComposedBookPart[];
  pages: readonly BookPage[];
}>;
