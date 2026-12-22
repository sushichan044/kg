import type { ParsedManuscript } from "../parser/parsed-manuscript";

/**
 * 扉。必ず奇数ページに置き、柱とノンブルを付けない。
 */
export type BookTitlePage = Readonly<{
  kind: "title-page";
  /**
   * 省くと書名
   */
  title?: string;
  /**
   * 省くと本の著者名
   */
  author?: string;
  /**
   * 裏のページ。`"blank"` は白ページ、`"next-part"` は次のセクションの始まり
   */
  back: "blank" | "next-part";
}>;

/**
 * 1 つの原稿から成る部分。必ず新しいページから始まる。
 */
export type BookSection = Readonly<{
  kind: "section";
  /**
   * 省くと、本にセクションが 1 つだけなら書名、そうでなければ題なし
   */
  title?: string;
  /**
   * 省くと本の著者名
   */
  author?: string;
  manuscript: ParsedManuscript;
}>;

export type BookPart = BookTitlePage | BookSection;

/**
 * 1 冊の本。`parts` はページに現れる順に並べる。
 */
export type Book = Readonly<{
  title: string;
  author: string;
  parts: readonly BookPart[];
}>;
