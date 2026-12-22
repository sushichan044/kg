import type { BookSection, BookTitlePage } from "./book";

/**
 * 原稿を除いた本の構成。省かれた題と著者名は、すでに補ってある。
 *
 * 原稿を持たないので、組版をするスレッドの外でも作れる。
 */
export type BookOutline = Readonly<{
  title: string;
  author: string;
  sectionCount: number;
  parts: readonly BookOutlinePart[];
}>;

export type BookOutlinePart =
  | Readonly<{
      kind: "title-page";
      title: string;
      author: string;
      back: BookTitlePage["back"];
    }>
  | Readonly<{ kind: "section"; title: string; author: string }>;

type BookOutlineInput = Readonly<{
  title: string;
  author: string;
  parts: ReadonlyArray<BookTitlePage | Omit<BookSection, "manuscript">>;
}>;

export const BookOutline = {
  of: ({ title, author, parts }: BookOutlineInput): BookOutline => {
    const sectionCount = parts.filter(({ kind }) => kind === "section").length;
    return {
      title,
      author,
      sectionCount,
      parts: parts.map((part): BookOutlinePart => {
        const partAuthor = part.author ?? author;
        return part.kind === "title-page"
          ? { kind: part.kind, title: part.title ?? title, author: partAuthor, back: part.back }
          : {
              kind: part.kind,
              title: part.title ?? (sectionCount === 1 ? title : ""),
              author: partAuthor,
            };
      }),
    };
  },
} as const;
