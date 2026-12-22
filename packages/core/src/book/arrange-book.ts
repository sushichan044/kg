import * as v from "valibot";

import { ManuscriptGeometry } from "../composer/manuscript-geometry";
import { ManuscriptResult } from "../result/manuscript-result";
import { ValidationIssue } from "../result/validation-issue";
import { BookContent, partContextAt } from "./book-content";
import type { PageContext } from "./book-content";
import type { BookOutline } from "./book-outline";
import { BookSettings } from "./book-settings";
import type { ComposeBookError } from "./compose-book-error";
import type { BookPage, ComposedBook, ComposedBookPart } from "./composed-book";

type NumberedPage = Pick<BookPage, "number" | "side" | "content">;

const BLANK = { kind: "blank" } as const;

function pageCount(part: ComposedBookPart): number {
  return part.kind === "title-page" ? 1 : part.composed.layout.pages.length;
}

/**
 * 部分のページを順に並べ、番号と左右を決め、足りないところに白ページを入れる。
 */
function numberPages(
  outline: BookOutline,
  parts: readonly ComposedBookPart[],
  { sectionStart, firstPageNumber }: BookSettings,
): NumberedPage[] {
  const pages: NumberedPage[] = [];
  const nextNumber = () => firstPageNumber + pages.length;
  const append = (content: BookPage["content"]) => {
    const number = nextNumber();
    // 縦組の本は右へ開くので、奇数ページが左に来る
    pages.push({ number, side: number % 2 === 0 ? "right" : "left", content });
  };

  for (const [index, part] of parts.entries()) {
    const before = outline.parts[index - 1];
    const startsOnBack = before?.kind === "title-page" && before.back === "next-part";
    const startsOnOdd =
      part.kind === "title-page" || (sectionStart === "next-odd-page" && !startsOnBack);
    if (startsOnOdd && nextNumber() % 2 === 0) append(BLANK);
    for (let page = 0; page < pageCount(part); page += 1)
      append({ kind: "part", part: index, page });
    const own = outline.parts[index];
    if (own?.kind === "title-page" && own.back === "blank") append(BLANK);
  }
  return pages;
}

type ArrangeBookOptions = Readonly<{ settings: BookSettings; content?: BookContent }>;

/**
 * 組み終えた部分を本のページに並べ、柱とノンブルを付ける。本文は組み直さない。
 *
 * `parts` は `outline.parts` と同じ並びで渡す。
 */
export function arrangeBook(
  outline: BookOutline,
  parts: readonly ComposedBookPart[],
  { settings, content = {} }: ArrangeBookOptions,
): ManuscriptResult<ComposedBook, ComposeBookError> {
  const checked = v.safeParse(BookSettings.schema, settings);
  if (!checked.success)
    return ManuscriptResult.fail({
      kind: "InvalidSettings",
      issues: ValidationIssue.from(checked.issues),
    });

  const { runningHead, folio } = { ...BookContent.defaults, ...content };
  const numbered = numberPages(outline, parts, checked.output);
  const pages: BookPage[] = [];
  for (const page of numbered) {
    const partIndex = page.content.kind === "part" ? page.content.part : -1;
    const part = partContextAt(outline, partIndex);
    if (page.content.kind === "blank" || part === undefined) {
      pages.push({ ...page, runningHead: null, folio: null });
      continue;
    }
    const context: PageContext = {
      ...part,
      page: {
        number: page.number,
        side: page.side,
        indexInPart: page.content.page,
        totalPages: numbered.length,
      },
    };
    const texts: Record<"runningHead" | "folio", string | null> = {
      runningHead: null,
      folio: null,
    };
    for (const [name, decide] of [
      ["runningHead", runningHead],
      ["folio", folio],
    ] as const) {
      try {
        const text = decide(context);
        texts[name] = text === "" ? null : text;
      } catch (cause) {
        return ManuscriptResult.fail({
          kind: "ContentThrew",
          content: name,
          part: partIndex,
          cause,
        });
      }
    }
    pages.push({ ...page, ...texts });
  }

  const { flow, appearance, page } = checked.output.composition;
  return ManuscriptResult.succeed({
    outline,
    settings: checked.output,
    geometry: ManuscriptGeometry.of(flow, appearance, page),
    parts,
    pages,
  });
}
