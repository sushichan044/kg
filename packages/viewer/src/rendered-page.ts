import { ManuscriptRange } from "@sushichan044/kg-core";
import type {
  ComposedTextFrame,
  SingleGlyphUnit,
  AnnotationPlacement,
  ComposedAnnotationFragment,
  ManuscriptDiagnostic,
  NovelLine,
  PresentationKind,
} from "@sushichan044/kg-core";

import { pageDiagnostics } from "./page-content";
import type { PageContent } from "./page-content";

export type DiagnosticBand = Readonly<{
  diagnostic: ManuscriptDiagnostic;
  offsetEm: number;
  advanceEm: number;
  lane: number;
  lanes: number;
  startsHere: boolean;
}>;

type PlacedBand = Omit<DiagnosticBand, "lane" | "lanes">;
export type RenderedCell = Readonly<{
  kind: "glyph";
  value: string;
  range: SingleGlyphUnit["range"];
  offsetEm: number;
  advanceEm: number;
  disposition: SingleGlyphUnit["disposition"];
  presentation: PresentationKind;
  drawnText: string;
  horizontal: Readonly<{ text: string; advanceEm: number }> | null;
  fallback: boolean;
  diagnostics: readonly ManuscriptDiagnostic[];
}>;
// 原稿にあるアキ（欧文間隔と、`！` や `？` の後ろの和字間隔）。字面は無いが、選択とコピーで
// 原稿どおりの文字列になるよう、文字として置く。行頭や行末で取り除いたアキは幅を持たない。
type RenderedSpace = Readonly<{
  kind: "space";
  value: string;
  range: SingleGlyphUnit["range"];
  offsetEm: number;
  advanceEm: number;
  suppressed: boolean;
}>;
export type EmphasisMark = Readonly<{
  key: string;
  mark: string;
  placement: AnnotationPlacement;
}>;

export type RenderedLine = Readonly<{
  id: string;
  line: NovelLine;
  bands: readonly DiagnosticBand[];
  cells: ReadonlyArray<RenderedCell | RenderedSpace>;
  marks: readonly EmphasisMark[];
}>;

export type RenderedFrame = Omit<ComposedTextFrame, "lines"> &
  Readonly<{ lines: ReadonlyArray<RenderedLine & Readonly<{ offsetEm: number }>> }>;

export type RenderedPage = Readonly<{
  /**
   * 読み上げ用の文字。枠の文字も含む
   */
  text: string;
  frames: readonly RenderedFrame[];
  diagnosticIds: ReadonlySet<string>;
  stages: ReadonlyArray<Readonly<{ id: string; lines: readonly RenderedLine[] }>>;
}>;

function linesText(lines: readonly NovelLine[]): string {
  return lines
    .map(({ items }) =>
      items
        .flatMap((item) =>
          item.kind === "glyph" ||
          item.kind === "combined-glyph" ||
          (item.kind === "glue" && item.origin === "source")
            ? [item.value]
            : [],
        )
        .join(""),
    )
    .join("\n");
}

function pageText({ page, frames }: PageContent): string {
  return [
    ...frames.map(({ lines }) => linesText(lines.map(({ line }) => line))),
    linesText(page.stages.flatMap(({ lines }) => lines)),
  ].join("\n");
}

export function annotationKey(annotation: ComposedAnnotationFragment): string {
  return `${annotation.kind}:${annotation.annotationRange.source.start}:${annotation.annotationRange.source.end}`;
}

function emphasisMarks(line: NovelLine): EmphasisMark[] {
  return line.annotations.flatMap((annotation) =>
    annotation.kind === "emphasis"
      ? annotation.placements.map((placement, index) => ({
          key: `${annotationKey(annotation)}:${index}`,
          mark: annotation.mark,
          placement,
        }))
      : [],
  );
}

function assignBandLanes(placed: readonly PlacedBand[]): DiagnosticBand[] {
  const groups: PlacedBand[][] = [];
  let group: PlacedBand[] = [];
  let groupEnd = Number.NEGATIVE_INFINITY;

  for (const band of placed) {
    if (group.length > 0 && band.offsetEm >= groupEnd) {
      groups.push(group);
      group = [];
      groupEnd = Number.NEGATIVE_INFINITY;
    }

    group.push(band);
    groupEnd = Math.max(groupEnd, band.offsetEm + band.advanceEm);
  }
  if (group.length > 0) groups.push(group);

  return groups.flatMap((overlapping) => {
    const laneEnds: number[] = [];
    const assigned = overlapping.map((band) => {
      let lane = laneEnds.findIndex((end) => end <= band.offsetEm);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(0);
      }
      laneEnds[lane] = band.offsetEm + band.advanceEm;

      return { ...band, lane };
    });

    return assigned.map(({ diagnostic, offsetEm, advanceEm, startsHere, lane }) => ({
      diagnostic,
      offsetEm,
      advanceEm,
      startsHere,
      lane,
      lanes: laneEnds.length,
    }));
  });
}

function lineDiagnostics(
  line: NovelLine,
  diagnostics: readonly ManuscriptDiagnostic[],
): Readonly<{ bands: DiagnosticBand[]; cells: Array<RenderedCell | RenderedSpace> }> {
  const cells: Array<RenderedCell | RenderedSpace> = [];
  const anchors: Array<
    Readonly<{
      ranges: readonly ManuscriptRange[];
      offsetEm: number;
      advanceEm: number;
      cell: { diagnostics: ManuscriptDiagnostic[] } | undefined;
    }>
  > = [];
  let spanStart = Number.POSITIVE_INFINITY;
  let spanEnd = Number.NEGATIVE_INFINITY;
  for (const item of line.items) {
    if (item.kind === "glyph" || item.kind === "combined-glyph") {
      const cell = {
        kind: "glyph",
        value: item.value,
        range: item.range,
        offsetEm: item.renderSpan.offsetEm,
        advanceEm: item.renderSpan.advanceEm,
        disposition: item.disposition,
        presentation: item.presentation,
        drawnText:
          (item.presentation === "tate-chu-yoko" ? undefined : item.drawnText) ?? item.value,
        horizontal:
          item.kind === "combined-glyph" && item.presentation === "tate-chu-yoko"
            ? { text: item.horizontalText, advanceEm: item.horizontalAdvanceEm }
            : null,
        fallback: item.kind === "glyph" && item.fallback === true,
        diagnostics: [] as ManuscriptDiagnostic[],
      } satisfies RenderedCell;
      cells.push(cell);
      for (const source of item.sources) {
        const ranges = source.kind === "exact" ? [source.range] : source.ranges;
        for (const { graphemes } of ranges) {
          spanStart = Math.min(spanStart, graphemes.start);
          spanEnd = Math.max(spanEnd, graphemes.end);
        }
        anchors.push({
          ranges,
          offsetEm: source.layoutSpan.offsetEm,
          advanceEm: source.layoutSpan.advanceEm,
          cell,
        });
      }
    } else if (item.kind === "suppressed") {
      cells.push({
        kind: "space",
        value: item.value,
        range: item.range,
        // 取り除くアキは行頭か行末にしかない
        offsetEm:
          item.range.graphemes.start === line.range?.graphemes.start ? 0 : line.inlineSizeEm,
        advanceEm: 0,
        suppressed: true,
      });
    } else if (item.kind === "glue" && item.origin === "source") {
      cells.push({
        kind: "space",
        value: item.value,
        range: item.range,
        offsetEm: item.offsetEm,
        advanceEm: item.widthEm,
        suppressed: false,
      });
      spanStart = Math.min(spanStart, item.range.graphemes.start);
      spanEnd = Math.max(spanEnd, item.range.graphemes.end);
      anchors.push({
        ranges: [item.range],
        offsetEm: item.offsetEm,
        advanceEm: item.widthEm,
        cell: undefined,
      });
    }
  }
  const placed = diagnostics.flatMap((diagnostic): PlacedBand[] => {
    // 行のどのアンカーとも重なりえない診断は、アンカーを調べるまでもなく除く。
    // ManuscriptRange.overlaps と同じ graphemes 座標で比べるので、結果は変わらない。
    if (!(diagnostic.range.graphemes.start < spanEnd && diagnostic.range.graphemes.end > spanStart))
      return [];
    const covered = anchors.filter(({ ranges }) =>
      ranges.some((range) => ManuscriptRange.overlaps(range, diagnostic.range)),
    );
    for (const anchor of covered) {
      if (anchor.cell !== undefined && !anchor.cell.diagnostics.includes(diagnostic))
        anchor.cell.diagnostics.push(diagnostic);
    }
    const first = covered[0];
    const last = covered.at(-1);
    if (first === undefined || last === undefined) return [];
    return [
      {
        diagnostic,
        offsetEm: first.offsetEm,
        advanceEm: last.offsetEm + last.advanceEm - first.offsetEm,
        startsHere: first.ranges.some(
          (range) =>
            diagnostic.range.source.start >= range.source.start &&
            diagnostic.range.source.start < range.source.end,
        ),
      },
    ];
  });
  placed.sort((left, right) => left.offsetEm - right.offsetEm || right.advanceEm - left.advanceEm);
  // コンポーザーは取り除いたアキを行の先頭の項目にする
  // 選択範囲の文字列は文書順で決まるので、こまを原稿の順に並べ直す
  cells.sort((left, right) => left.range.graphemes.start - right.range.graphemes.start);
  return { bands: assignBandLanes(placed), cells };
}

function renderLine(
  line: NovelLine,
  index: number,
  diagnostics: readonly ManuscriptDiagnostic[],
): RenderedLine {
  const { bands, cells } = lineDiagnostics(line, diagnostics);
  return { id: `line:${index}`, line, bands, cells, marks: emphasisMarks(line) };
}

function renderFrame(
  frame: Omit<ComposedTextFrame, "lines">,
  lines: ComposedTextFrame["lines"],
): RenderedFrame {
  return {
    ...frame,
    // 枠の文字は原稿に無いので、診断は付かない
    lines: lines.map(({ offsetEm, line }, index) =>
      Object.assign(renderLine(line, index, []), { offsetEm }),
    ),
  };
}

/**
 * 組版結果の 1 ページを、描く要素の並びに直す。
 */
export function renderPage(content: PageContent): RenderedPage {
  const { page, frames, diagnostics } = content;
  const own = pageDiagnostics(page, diagnostics);
  const diagnosticIds = new Set<string>();
  const stages = page.stages.map((stage, stageIndex) => ({
    id: `stage:${stageIndex}`,
    lines: stage.lines.map((line, lineIndex) => {
      const rendered = renderLine(line, lineIndex, own);
      for (const { diagnostic } of rendered.bands) diagnosticIds.add(diagnostic.id);
      return rendered;
    }),
  }));
  return {
    text: pageText(content),
    frames: frames.map(({ lines, ...frame }) => renderFrame(frame, lines)),
    diagnosticIds,
    stages,
  };
}
