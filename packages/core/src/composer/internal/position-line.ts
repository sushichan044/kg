import { tateChuYokoHorizontalText, verticalText } from "../../internal/japanese-punctuation";
import { ManuscriptRange } from "../../range/manuscript-range";
import type { CombinedGlyphUnit } from "../combined-glyph-unit";
import type { InlineSpan } from "../inline-span";
import type { NovelLine } from "../novel-line";
import { PositionedInlineItem } from "../positioned-inline-item";
import type { SingleGlyphUnit } from "../single-glyph-unit";
import type { SourcePlacement } from "../source-placement";
import { Hyphenation } from "./hyphenation";
import type { MeasuredAtom } from "./measure-paragraph";
import type { ParagraphLinePlan } from "./paragraph-line-plan";

export type RenderUnit = SingleGlyphUnit | CombinedGlyphUnit;

type PositionedMember = Readonly<{
  kind: "member";
  atom: MeasuredAtom;
  layoutSpan: InlineSpan;
  renderSpan: InlineSpan;
  disposition: "placed" | "hanging";
}>;

type PositionedSpacing = Exclude<PositionedInlineItem, RenderUnit>;

function renderUnits(
  raw: ReadonlyArray<PositionedMember | PositionedSpacing>,
): PositionedInlineItem[] | undefined {
  const items: PositionedInlineItem[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const first = raw[index];
    if (first === undefined) continue;
    if (first.kind !== "member") {
      items.push(first);
      continue;
    }
    const members = [first];
    if (first.atom.combineRun) {
      while (index + 1 < raw.length) {
        const next = raw[index + 1];
        if (next?.kind !== "member" || next.atom.renderGroup !== first.atom.renderGroup) break;
        members.push(next);
        index += 1;
      }
    }
    const last = members.at(-1);
    if (last === undefined) return undefined;
    const range = ManuscriptRange.merge(members.map(({ atom }) => atom.grapheme.range));
    if (range === null) return undefined;
    const sources: SourcePlacement[] = [];
    for (let memberIndex = 0; memberIndex < members.length; memberIndex += 1) {
      const member = members[memberIndex];
      if (member === undefined) return undefined;
      const cluster = member.atom.clusterRange;
      if (cluster === null) {
        sources.push({
          kind: "exact",
          range: member.atom.grapheme.range,
          layoutSpan: member.layoutSpan,
        });
        continue;
      }
      const shared = members.slice(
        memberIndex,
        memberIndex + cluster.graphemes.end - cluster.graphemes.start,
      );
      if (
        shared.some(
          ({ atom }) =>
            atom.clusterRange === null ||
            atom.clusterRange.graphemes.start !== cluster.graphemes.start ||
            atom.clusterRange.graphemes.end !== cluster.graphemes.end,
        )
      )
        return undefined;
      const end = shared.at(-1);
      if (end === undefined || shared.length !== cluster.graphemes.end - cluster.graphemes.start)
        return undefined;
      sources.push({
        kind: "shared",
        ranges: shared.map(({ atom }) => atom.grapheme.range),
        layoutSpan: {
          offsetEm: member.layoutSpan.offsetEm,
          advanceEm:
            end.layoutSpan.offsetEm + end.layoutSpan.advanceEm - member.layoutSpan.offsetEm,
        },
      });
      memberIndex += shared.length - 1;
    }
    let renderStart = Number.POSITIVE_INFINITY;
    let renderEnd = Number.NEGATIVE_INFINITY;
    for (const { atom, renderSpan } of members) {
      if (
        atom.clusterRange !== null &&
        atom.grapheme.range.graphemes.start !== atom.clusterRange.graphemes.start
      )
        continue;
      renderStart = Math.min(renderStart, renderSpan.offsetEm);
      renderEnd = Math.max(renderEnd, renderSpan.offsetEm + renderSpan.advanceEm);
    }
    const common = {
      value: members.map(({ atom }) => atom.grapheme.value).join(""),
      range,
      sources,
      layoutSpan: {
        offsetEm: first.layoutSpan.offsetEm,
        advanceEm: last.layoutSpan.offsetEm + last.layoutSpan.advanceEm - first.layoutSpan.offsetEm,
      },
      renderSpan: { offsetEm: renderStart, advanceEm: renderEnd - renderStart },
    };
    const presentation = first.atom.presentation;
    if (first.atom.combineRun) {
      if (members.length < 2 || (presentation !== "tate-chu-yoko" && presentation !== "sideways"))
        return undefined;
      if (presentation === "sideways") {
        items.push({ ...common, kind: "combined-glyph", presentation, disposition: "placed" });
      } else {
        const { horizontalAdvanceEm } = first.atom;
        if (horizontalAdvanceEm === null) return undefined;
        items.push({
          ...common,
          kind: "combined-glyph",
          presentation,
          disposition: "placed",
          horizontalText: tateChuYokoHorizontalText(common.value),
          horizontalAdvanceEm,
        });
      }
    } else {
      if (presentation === "tate-chu-yoko") return undefined;
      const drawnText = presentation === "mixed" ? verticalText(common.value) : common.value;
      items.push({
        ...common,
        kind: "glyph",
        presentation,
        disposition: first.disposition,
        ...(drawnText === common.value ? {} : { drawnText }),
        ...(first.atom.fallback ? { fallback: true as const } : {}),
      });
    }
  }
  return items;
}

/**
 * 行末の欧文に、原稿には無いハイフンを補う。幅を持つのは描画だけで、原稿の字の位置は変えない。
 */
function hyphenated(
  items: readonly PositionedInlineItem[],
  hyphenAdvanceEm: number,
): PositionedInlineItem[] {
  return items.map((item, index) =>
    index === items.length - 1 &&
    PositionedInlineItem.isRenderUnit(item) &&
    item.presentation === "sideways"
      ? {
          ...item,
          drawnText: `${item.value}${Hyphenation.mark}`,
          renderSpan: {
            offsetEm: item.renderSpan.offsetEm,
            advanceEm: item.renderSpan.advanceEm + hyphenAdvanceEm,
          },
        }
      : item,
  );
}

export function positionLine(
  atoms: readonly MeasuredAtom[],
  sourceGapIndexes: ReadonlySet<number>,
  plan: ParagraphLinePlan,
): NovelLine | undefined {
  const items: Array<PositionedMember | PositionedSpacing> = plan.suppressedIndexes.flatMap(
    (index) => {
      const atom = atoms[index];
      return atom === undefined
        ? []
        : [
            {
              kind: "suppressed",
              value: atom.grapheme.value,
              range: atom.grapheme.range,
              reason: "question-or-exclamation-gap",
            } as const,
          ];
    },
  );
  const spacings = new Map(plan.pairSpacings.map((spacing) => [spacing.boundary, spacing]));
  const characterSpacings = new Map(
    plan.characterSpacings.map((spacing) => [spacing.index, spacing]),
  );
  const boxAdjustments = new Map(plan.boxAdjustments?.map((box) => [box.index, box]));
  let offsetEm = 0;
  const adjustmentOf = (widthEm: number, naturalWidthEm: number) =>
    widthEm < naturalWidthEm ? "shrunk" : widthEm > naturalWidthEm ? "stretched" : "natural";
  const positionSpacing = (spacing: ParagraphLinePlan["pairSpacings"][number]) => {
    if (spacing.kind === "kern") {
      items.push({ kind: "kern", offsetEm, widthEm: spacing.widthEm });
    } else {
      items.push({
        kind: "glue",
        origin: "generated",
        offsetEm,
        widthEm: spacing.widthEm,
        naturalWidthEm: spacing.naturalWidthEm,
        adjustment: adjustmentOf(spacing.widthEm, spacing.naturalWidthEm),
      });
    }
    offsetEm += spacing.widthEm;
  };

  for (let index = plan.contentStart; index < plan.end; index += 1) {
    const spacing = spacings.get(index);
    if (spacing !== undefined) positionSpacing(spacing);

    const atom = atoms[index];
    if (atom === undefined) continue;
    // `！` や `？` の後ろに置く和字間隔と、欧文間隔。欧文間隔は、
    // JLReq がボックスを持つ文字ではなくアキとして定めている。
    // どちらも字面を持たずソースに由来するので、どちらもソースのグルーとして行に残す。
    // 行の調整処理で幅を変えるのは欧文間隔だけだ。
    const characterSpacing = characterSpacings.get(index);
    if (sourceGapIndexes.has(index) || characterSpacing !== undefined) {
      const naturalWidthEm = characterSpacing?.naturalWidthEm ?? atom.boxAdvanceEm;
      const widthEm = characterSpacing?.widthEm ?? atom.boxAdvanceEm;
      items.push({
        kind: "glue",
        origin: "source",
        value: atom.grapheme.value,
        range: atom.grapheme.range,
        offsetEm,
        widthEm,
        naturalWidthEm,
        adjustment: adjustmentOf(widthEm, naturalWidthEm),
      });
      offsetEm += widthEm;
      continue;
    }

    const hanging = plan.hangingIndex === index;
    const adjusted = boxAdjustments.get(index);
    const layoutAdvanceEm = hanging ? 0 : (adjusted?.advanceEm ?? atom.boxAdvanceEm);
    items.push({
      kind: "member",
      atom,
      layoutSpan: { offsetEm, advanceEm: layoutAdvanceEm },
      renderSpan: {
        offsetEm: offsetEm + (adjusted?.renderOffsetEm ?? atom.renderOffsetEm),
        advanceEm: atom.renderAdvanceEm,
      },
      disposition: hanging ? "hanging" : "placed",
    });
    offsetEm += layoutAdvanceEm;
  }
  const trailingSpacing = spacings.get(plan.end);
  if (trailingSpacing !== undefined) positionSpacing(trailingSpacing);

  const rendered = renderUnits(items);
  if (rendered === undefined) return undefined;
  const positioned =
    plan.hyphenAdvanceEm === undefined ? rendered : hyphenated(rendered, plan.hyphenAdvanceEm);
  const ranges = positioned.flatMap((item) =>
    PositionedInlineItem.isRenderUnit(item) ||
    item.kind === "suppressed" ||
    (item.kind === "glue" && item.origin === "source")
      ? [item.range]
      : [],
  );
  return {
    range: ManuscriptRange.merge(ranges),
    inlineSizeEm: Math.max(0, plan.inlineSizeEm),
    items: positioned,
    break: plan.break,
    annotations: [],
  };
}
