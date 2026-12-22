import type { BookOutline } from "./book-outline";
import type { OpeningLine } from "./opening-line";

export type PartContext = Readonly<{
  book: Readonly<{ title: string; author: string; sectionCount: number }>;
  part: Readonly<{
    kind: "section" | "title-page";
    /**
     * `Book.parts` の中での位置
     */
    index: number;
    title: string;
    author: string;
  }>;
}>;

export type PageContext = PartContext &
  Readonly<{
    page: Readonly<{
      number: number;
      side: "left" | "right";
      /**
       * その部分の何ページ目か。0 から数える
       */
      indexInPart: number;
      /**
       * 白ページも含めた本の全ページ数
       */
      totalPages: number;
    }>;
  }>;

/**
 * 本文のほかにページへ置く文字を決める関数。省いたものは `BookContent.defaults` と同じになる。
 *
 * 白ページに対しては呼ばない。
 */
export type BookContent = Readonly<{
  /**
   * 柱。`null` なら置かない
   */
  runningHead?: (context: PageContext) => string | null;
  /**
   * ノンブル。`null` なら置かない
   */
  folio?: (context: PageContext) => string | null;
  /**
   * セクションの書き出しと扉に置く行。空なら置かない
   */
  opening?: (context: PartContext) => readonly OpeningLine[];
}>;

function sectionTitle({ book, part }: PartContext): string {
  return part.title === "" || part.author === "" || part.author === book.author
    ? part.title
    : `${part.title}（${part.author}）`;
}

export const BookContent = {
  defaults: {
    /**
     * 偶数ページに書名、奇数ページにセクションの題。扉とセクションの最初のページには置かない
     */
    runningHead: (context) => {
      if (context.part.kind === "title-page" || context.page.indexInPart === 0) return null;
      return context.page.number % 2 === 0 ? context.book.title : sectionTitle(context);
    },

    /**
     * ページ番号。扉には置かない
     */
    folio: ({ part, page }) => (part.kind === "title-page" ? null : String(page.number)),

    /**
     * 題と著者名。複数の作品を収めた本では、本の著者と違う場合だけ著者名を置く
     */
    opening: ({ book, part }) => {
      const isTitlePage = part.kind === "title-page";
      const withAuthor = isTitlePage || book.sectionCount === 1 || part.author !== book.author;
      return [
        { text: part.title, scale: isTitlePage ? 2 : 1.3, align: "start" },
        ...(withAuthor
          ? [{ text: part.author, scale: isTitlePage ? 1.3 : 1, align: "end" as const }]
          : []),
      ];
    },
  } as const satisfies Required<BookContent>,
} as const;

export function partContextAt(outline: BookOutline, index: number): PartContext | undefined {
  const part = outline.parts[index];
  if (part === undefined) return undefined;
  const { title, author, sectionCount } = outline;
  return {
    book: { title, author, sectionCount },
    part: { kind: part.kind, index, title: part.title, author: part.author },
  };
}
