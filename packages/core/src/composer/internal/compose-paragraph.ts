import type { ManuscriptAnnotation } from "../../parser/annotation/manuscript-annotation";
import { ManuscriptResult } from "../../result/manuscript-result";
import { NovelLine } from "../novel-line";
import { PositionedInlineItem } from "../positioned-inline-item";
import { annotationFragments } from "./line-annotations";
import type { MeasuredParagraph } from "./measure-paragraph";
import { paragraphCandidates } from "./paragraph-candidates";
import { layoutParagraph } from "./paragraph-layout";
import { positionLine } from "./position-line";

export function composeParagraph(
  measured: MeasuredParagraph,
  annotations: readonly ManuscriptAnnotation[],
  lineLengthEm: number,
): ManuscriptResult<NovelLine[], { reason: string }> {
  if (measured.atoms.length === 0) return ManuscriptResult.succeed([NovelLine.empty()]);

  const candidates = paragraphCandidates(measured, annotations, lineLengthEm);
  let refusalReason: string | undefined;
  const plans = layoutParagraph(
    candidates.elements,
    lineLengthEm,
    (start, end, cursor) => {
      const result = candidates.resolve(start, end, cursor);
      if (result.kind === "candidate") return result.line;
      refusalReason = result.reason;
      return undefined;
    },
    candidates.boundaryAllowed,
    candidates.reach,
  );
  if (plans.length === 0)
    return ManuscriptResult.fail({
      reason: refusalReason ?? "no legal sequence of lines reaches the paragraph end",
    });

  const lines: NovelLine[] = [];
  for (const [index, plan] of plans.entries()) {
    const line = positionLine(measured.atoms, measured.suppressedIndexes, plan);
    if (line === undefined)
      return ManuscriptResult.fail({ reason: "render units cannot preserve their source members" });
    const fragments = annotationFragments(
      line.items.filter(PositionedInlineItem.isRenderUnit),
      line.items.filter((item) => item.kind === "suppressed"),
      line.items.flatMap((item) =>
        item.kind === "glue" && item.origin === "source" ? [item] : [],
      ),
      annotations,
      plan.rubyPlacements ?? [],
      candidates.emphasisForUnit,
    );
    if (fragments === undefined)
      return ManuscriptResult.fail({
        reason: "annotation fragments cannot preserve their reading positions",
      });
    lines.push(
      index === plans.length - 1
        ? { ...line, annotations: fragments, paragraphEnd: true }
        : { ...line, annotations: fragments },
    );
  }
  return ManuscriptResult.succeed(lines);
}
