import * as v from "valibot";

import type { ManuscriptDiagnostic } from "../diagnostic/manuscript-diagnostic";
import { ManuscriptResult } from "../result/manuscript-result";
import { ValidationIssue } from "../result/validation-issue";
import { arrangeBook } from "./arrange-book";
import type { Book } from "./book";
import type { BookComposer } from "./book-composer";
import type { BookContent } from "./book-content";
import { BookOutline } from "./book-outline";
import { BookSettings } from "./book-settings";
import type { ComposeBookError } from "./compose-book-error";
import type { ComposedBook, ComposedBookPart } from "./composed-book";
import { resolveOpenings } from "./resolve-openings";

export type ComposeBookOptions = Readonly<{
  composer: BookComposer;
  settings: BookSettings;
  content?: BookContent;
}>;

/**
 * 本を組む。各部分を組んでから、ページの番号と左右、柱、ノンブルを決める。
 */
export function composeBook(
  book: Book,
  { composer, settings, content = {} }: ComposeBookOptions,
): ManuscriptResult<ComposedBook, ComposeBookError> {
  const checked = v.safeParse(BookSettings.schema, settings);
  if (!checked.success)
    return ManuscriptResult.fail({
      kind: "InvalidSettings",
      issues: ValidationIssue.from(checked.issues),
    });

  const outline = BookOutline.of(book);
  const openings = resolveOpenings(outline, content);
  if (!openings.ok) return openings;

  const parts: ComposedBookPart[] = [];
  const warnings: ManuscriptDiagnostic[] = [];
  for (const [index, part] of book.parts.entries()) {
    const options = {
      opening: openings.value[index] ?? [],
      settings: checked.output.composition,
    };
    const composed =
      part.kind === "title-page"
        ? composer.composeTitlePage(index, options)
        : composer.composeSection(index, part.manuscript, options);
    if (!composed.ok) return composed;
    parts.push(composed.value);
    warnings.push(...composed.warnings);
  }
  const arranged = arrangeBook(outline, parts, { settings: checked.output, content });
  return arranged.ok ? ManuscriptResult.succeed(arranged.value, warnings) : arranged;
}
