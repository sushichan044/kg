import * as v from "valibot";

import { ManuscriptResult } from "../result/manuscript-result";
import { ValidationIssue } from "../result/validation-issue";
import { BookContent, partContextAt } from "./book-content";
import type { BookOutline } from "./book-outline";
import type { ComposeBookError } from "./compose-book-error";
import { OpeningLine } from "./opening-line";

/**
 * 部分ごとに、書き出しと扉に置く行を決める。文字の無い行は除く。
 */
export function resolveOpenings(
  outline: BookOutline,
  { opening = BookContent.defaults.opening }: BookContent = {},
): ManuscriptResult<ReadonlyArray<readonly OpeningLine[]>, ComposeBookError> {
  const openings: Array<readonly OpeningLine[]> = [];
  for (const part of outline.parts.keys()) {
    const context = partContextAt(outline, part);
    if (context === undefined) continue;
    let raw: unknown;
    try {
      raw = opening(context);
    } catch (cause) {
      return ManuscriptResult.fail({ kind: "ContentThrew", content: "opening", part, cause });
    }
    const lines = v.safeParse(OpeningLine.listSchema, raw);
    if (!lines.success)
      return ManuscriptResult.fail({
        kind: "InvalidOpening",
        part,
        issues: ValidationIssue.from(lines.issues),
      });
    openings.push(lines.output.filter(({ text }) => text.trim() !== ""));
  }
  return ManuscriptResult.succeed(openings);
}
