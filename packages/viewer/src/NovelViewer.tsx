import { composeManuscript, FontPreset, ManuscriptRange } from "@sushichan044/kg-core";
import type {
  SingleGlyphUnit,
  AnnotationPlacement,
  ComposedAnnotationFragment,
  DiagnosticSeverity,
  ManuscriptDiagnostic,
  NovelComposedManuscript,
  NovelLine,
  NovelPage as ComposedNovelPage,
  PresentationKind,
} from "@sushichan044/kg-core";
import { resolveGlyphOrientation } from "@sushichan044/kg-core/plugin";
import type { GlyphOrientation } from "@sushichan044/kg-core/plugin";
import {
  memo,
  Suspense,
  use,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { CSSProperties, Ref, RefCallback, RefObject, ReactNode } from "react";

import { DiagnosticHover } from "./DiagnosticHover";
import { DiagnosticMarker } from "./DiagnosticMarker";
import { fitZoom } from "./fit-zoom";
import { pageDiagnostics, useProgressivePages } from "./progressive-pages";
import type { PageContent } from "./progressive-pages";
import { copyManuscriptText } from "./selection-text";
import type { ReadyTypography, RenderTypography } from "./typography";
import { cssFontFeatures } from "./typography-profile";
import { TypographyContext, TypographyProvider } from "./TypographyProvider";
import { TypographyLoading, TypographyStatus } from "./TypographyStatus";
import { splitUprightHalfwidth } from "./upright-halfwidth";
import { useTypography } from "./use-typography";

const NO_DIAGNOSTICS: readonly ManuscriptDiagnostic[] = [];
const DEFAULT_ZOOM = { value: 100, min: 1, max: Number.MAX_SAFE_INTEGER, step: 1 } satisfies Omit<
  NovelViewerZoom,
  "onChange"
>;

export type NovelViewerProps = Readonly<{
  composed: NovelComposedManuscript;
  /**
   * 組版に使った書体 省略すると書体を読み込み、その実測値で組版し直す
   */
  typography?: RenderTypography;
  diagnostics?: readonly ManuscriptDiagnostic[];
  /**
   * 選択中の診断 変わるとその位置までスクロールする
   */
  activeDiagnosticId?: string | null;
  /**
   * 拡大率をアプリ側で持つときに渡す
   */
  zoom?: NovelViewerZoom;
  /**
   * ページ全体が収まる拡大率に合わせ続ける
   */
  fit?: boolean;
  /**
   * 原稿用紙のような罫線を描く 既定は `true`
   */
  showGrid?: boolean;
  /**
   * 見開きで並べる
   */
  spread?: boolean;
  /**
   * 1 ページ目を置く側 既定は `"right"`
   */
  startPageSide?: "left" | "right";
  ariaLabel?: string;
  /**
   * ルート要素 `.kgv-viewer` に足すクラス
   */
  className?: string;
  onViewEvent?: (event: NovelViewEvent) => void;
  onDiagnosticSelect?: (diagnostic: ManuscriptDiagnostic) => void;
  ref?: Ref<NovelViewHandle>;
}>;

export type NovelViewerZoom = Readonly<{
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}>;

export type NovelViewEvent = Readonly<{ kind: "visible-page.change"; page: number }>;

export type NovelViewHandle = Readonly<{
  scrollToPage: (index: number) => void;
  scrollToDiagnostic: (id: string) => void;
  getVisiblePage: () => number;
}>;

type NovelStyle = CSSProperties & {
  "--kgv-cell-size": string;
  "--kgv-line-gap": string;
  "--kgv-line-length": number;
  "--kgv-stage-gap": string;
  "--kgv-margin-top": string;
  "--kgv-margin-bottom": string;
  "--kgv-margin-inner": string;
  "--kgv-margin-outer": string;
  "--kgv-manuscript-font": string;
  "--kgv-fallback-font": string;
  "--kgv-font-features": string;
  "--kgv-western-kerning": string;
  "--kgv-font-synthesis": string;
  "--kgv-page-height": string;
  "--kgv-page-width": string;
  "--kgv-folio-top": string;
};

type PositionedStyle = CSSProperties & {
  "--kgv-item-advance": number;
  "--kgv-item-offset": number;
};

type TateChuYokoStyle = CSSProperties & {
  "--kgv-tate-chu-yoko-scale": number;
  "--kgv-tate-chu-yoko-source-scale"?: number;
};

type BandStyle = CSSProperties & {
  "--kgv-band-lane": number;
  "--kgv-band-lanes": number;
  "--kgv-band-length": number;
  "--kgv-band-offset": number;
};

function pageText(page: ComposedNovelPage): string {
  return page.stages
    .flatMap(({ lines }) =>
      lines.map(({ items }) =>
        items
          .flatMap((item) =>
            item.kind === "glyph" ||
            item.kind === "combined-glyph" ||
            (item.kind === "glue" && item.origin === "source")
              ? [item.value]
              : [],
          )
          .join(""),
      ),
    )
    .join("\n");
}

function graphemeSeverity(
  diagnostics: readonly ManuscriptDiagnostic[],
): DiagnosticSeverity | undefined {
  if (diagnostics.length === 0) return undefined;
  return diagnostics.some(({ severity }) => severity === "error") ? "error" : "warning";
}

function joinClassNames(...names: Array<string | false | undefined>): string {
  return names.filter((name) => name !== undefined && name !== "").join(" ");
}

function annotationKey(annotation: ComposedAnnotationFragment): string {
  return `${annotation.kind}:${annotation.annotationRange.source.start}:${annotation.annotationRange.source.end}`;
}

function annotationsForRange(
  line: NovelLine,
  range: SingleGlyphUnit["range"],
): readonly ComposedAnnotationFragment[] {
  return line.annotations.filter(
    (annotation) =>
      annotation.kind !== "ruby" && ManuscriptRange.overlaps(annotation.fragmentRange, range),
  );
}

function wrapAnnotations(
  annotations: readonly ComposedAnnotationFragment[],
  children: ReactNode,
): ReactNode {
  return annotations.reduceRight<ReactNode>((wrapped, annotation) => {
    switch (annotation.kind) {
      case "bold": {
        return (
          <strong key={annotationKey(annotation)} data-annotation="bold">
            {wrapped}
          </strong>
        );
      }
      case "italic": {
        return (
          <em key={annotationKey(annotation)} data-annotation="italic">
            {wrapped}
          </em>
        );
      }
      case "emphasis": {
        // 圏点そのものは、ここではなく下のレイヤーが配置する。
        // text-emphasis は圏点の空きを文字自身のボックスの内側に確保し、
        // そのボックスのどこに置くかはエンジンごとに異なる。そのため文字がこまからずれてしまう。
        return (
          <span key={annotationKey(annotation)} data-annotation="emphasis">
            {wrapped}
          </span>
        );
      }
      case "ruby": {
        return wrapped;
      }
    }
  }, children);
}

type DiagnosticBand = Readonly<{
  diagnostic: ManuscriptDiagnostic;
  offsetEm: number;
  advanceEm: number;
  lane: number;
  lanes: number;
  startsHere: boolean;
}>;

type PlacedBand = Omit<DiagnosticBand, "lane" | "lanes">;
type RenderedCell = Readonly<{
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
type EmphasisMark = Readonly<{
  key: string;
  mark: string;
  placement: AnnotationPlacement;
}>;

type DecorationStyle = PositionedStyle & {
  "--kgv-decoration-block-offset": number;
  "--kgv-decoration-block-size": number;
};

function decorationStyle(placement: AnnotationPlacement): DecorationStyle {
  return {
    "--kgv-item-offset": placement.inlineSpan.offsetEm,
    "--kgv-item-advance": placement.inlineSpan.advanceEm,
    "--kgv-decoration-block-offset": placement.blockOffsetEm,
    "--kgv-decoration-block-size": placement.blockSizeEm,
  };
}

// 同梱フォントに無い字は、先頭のフォントを除いた並びで描く
// 同梱フォントと代替フォントが同じ行に混ざると、縦組ではベースラインの合わせ方の差が左右のずれになる
function fallbackFontFamily(family: string): string {
  const separator = family.indexOf(",");
  return separator === -1 ? family : family.slice(separator + 1).trim();
}

// mixed は CSS の text-orientation に任せず、計測と同じ resolveGlyphOrientation で字ごとに固定する
function glyphOrientation(value: string, kind: PresentationKind): GlyphOrientation | undefined {
  return kind === "tate-chu-yoko" ? undefined : resolveGlyphOrientation(value, kind);
}

function uprightText(value: string): ReactNode {
  const parts = splitUprightHalfwidth(value);
  if (parts.every(({ combined }) => !combined)) return value;
  return (
    <span>
      {parts.map(({ start, text, combined }) =>
        combined ? (
          <span key={start} className="kgv-upright-halfwidth">
            {text}
          </span>
        ) : (
          text
        ),
      )}
    </span>
  );
}

// ルビは選択範囲に入らないよう生成コンテンツで描くので、半角形も部分ごとの生成コンテンツに分ける
function rubyReading(value: string): { "data-text"?: string; children?: ReactNode } {
  const parts = splitUprightHalfwidth(value);
  if (parts.every(({ combined }) => !combined)) return { "data-text": value };
  return {
    children: (
      <span className="kgv-upright-parts">
        {parts.map(({ start, text, combined }) => (
          <span
            key={start}
            className={joinClassNames(
              "kgv-upright-part",
              combined ? "kgv-upright-halfwidth" : undefined,
            )}
            data-text={text}
          />
        ))}
      </span>
    ),
  };
}

function presentationClass(value: string, kind: PresentationKind): string | undefined {
  switch (glyphOrientation(value, kind)) {
    case "upright": {
      return "kgv-glyph-upright";
    }
    case "sideways": {
      return "kgv-glyph-sideways";
    }
    case undefined: {
      return undefined;
    }
  }
}

// 縦中横は text-combine-upright に任せず、横組みの字をコンポーザーが測った幅から全角 1 字分に縮める
// WebKit は text-combine-upright の字を選択範囲の文字列で U+FFFC に置き換え、1em に収まらない連なりを組まずに縦に並べる
// 描く字が原稿と違うとき（`！？` は `!?` で描く）は、字を生成コンテンツで描き、選択とコピーのための原稿の字を透明にして重ねる
function TateChuYoko({
  value,
  horizontalText,
  horizontalAdvanceEm,
}: Readonly<{
  value: string;
  horizontalText: string;
  horizontalAdvanceEm: number;
}>) {
  const substituted = horizontalText !== value;
  const style: TateChuYokoStyle = {
    "--kgv-tate-chu-yoko-scale": Math.min(1, 1 / horizontalAdvanceEm),
    // 原稿の字は 1 字が全角 1 字分。親の縮小を打ち消したうえで、字数で割って全角 1 字分に収める
    ...(substituted
      ? { "--kgv-tate-chu-yoko-source-scale": Math.max(1, horizontalAdvanceEm) / value.length }
      : {}),
  };
  return (
    <span
      lang="ja"
      className="kgv-glyph kgv-glyph-tate-chu-yoko"
      data-text={substituted ? horizontalText : undefined}
      style={style}
    >
      {substituted ? <span className="kgv-tate-chu-yoko-source">{value}</span> : value}
    </span>
  );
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

function renderRuby(annotation: Extract<ComposedAnnotationFragment, { kind: "ruby" }>) {
  return (
    <ruby
      key={annotationKey(annotation)}
      className="kgv-annotation kgv-ruby-fragment"
      data-annotation="ruby"
      data-ruby-fit={annotation.rubyKind}
      aria-hidden="true"
    >
      <span className="kgv-ruby-base-placeholder" />
      <rt>
        <span className="kgv-ruby">
          {annotation.readingItems.map((item) => (
            <span
              key={`${item.textRange.start}:${item.value}`}
              className={joinClassNames(
                "kgv-ruby-character",
                item.fallback === true && "kgv-glyph-fallback",
              )}
              data-side={item.placement.side}
              style={decorationStyle(item.placement)}
              {...rubyReading(item.value)}
            />
          ))}
        </span>
      </rt>
    </ruby>
  );
}

type RenderedLine = Readonly<{
  id: string;
  line: NovelLine;
  bands: readonly DiagnosticBand[];
  cells: ReadonlyArray<RenderedCell | RenderedSpace>;
  marks: readonly EmphasisMark[];
}>;

type RenderedPage = Readonly<{
  text: string;
  diagnosticIds: ReadonlySet<string>;
  stages: ReadonlyArray<Readonly<{ id: string; lines: readonly RenderedLine[] }>>;
}>;

function renderPage({ page, diagnostics }: PageContent): RenderedPage {
  const own = pageDiagnostics(page, diagnostics);
  const diagnosticIds = new Set<string>();
  const stages = page.stages.map((stage, stageIndex) => ({
    id: `stage:${stageIndex}`,
    lines: stage.lines.map((line, lineIndex) => {
      const { bands, cells } = lineDiagnostics(line, own);
      for (const { diagnostic } of bands) diagnosticIds.add(diagnostic.id);
      return { id: `line:${lineIndex}`, line, bands, cells, marks: emphasisMarks(line) };
    }),
  }));
  return { text: pageText(page), diagnosticIds, stages };
}

// React Compiler はフックの戻り値を変更されない値として扱う。フックを通さないと、
// ページの内容を作る処理が描画のスコープにまとめられ、選択中の診断が変わるたびに作り直される。
function useRenderedPage(content: PageContent | null): RenderedPage | null {
  // フックを呼ばないフックは、指示しないとコンパイルの対象にならない。
  "use memo";
  return content === null ? null : renderPage(content);
}

// 指定されたページへ移動する。ページの要素がまだ無ければ、描画されるまで保留する。
function scrollPageIntoView(
  index: number,
  pageCount: number,
  refs: Readonly<{
    pages: RefObject<Array<HTMLElement | null>>;
    pending: RefObject<number | null>;
    visible: RefObject<number>;
  }>,
  draw: (index: number) => void,
): void {
  const target = Math.min(Math.max(Math.trunc(index), 0), pageCount - 1);
  refs.visible.current = target;
  draw(target);
  const page = refs.pages.current[target];
  if (page === null || page === undefined) refs.pending.current = target;
  else {
    refs.pending.current = null;
    page.scrollIntoView({ block: "start" });
  }
}

type PageFrameProps = Readonly<{
  content: PageContent | null;
  pageIndex: number;
  pageCount: number;
  pageSide: "left" | "right";
  gridRow: number | undefined;
  showGrid: boolean;
  ruleCellCount: number;
  activeDiagnosticId: string | null;
  container: RefObject<HTMLDivElement | null>;
  registerPage: (pageIndex: number, element: HTMLElement | null) => void;
  registerDiagnostic: (id: string, element: HTMLButtonElement | null) => void;
  onDiagnosticSelect: (diagnostic: ManuscriptDiagnostic) => void;
}>;

// ページの数だけ並ぶので、組版結果の一部だけが変わったときに残りのページを描き直さない
const PageFrame = memo(function PageFrame({
  content,
  activeDiagnosticId,
  ...props
}: PageFrameProps) {
  const rendered = useRenderedPage(content);
  return (
    <NovelPage
      {...props}
      rendered={rendered}
      activeDiagnosticId={
        activeDiagnosticId !== null && rendered?.diagnosticIds.has(activeDiagnosticId) === true
          ? activeDiagnosticId
          : null
      }
    />
  );
});

type NovelPageProps = Omit<PageFrameProps, "content"> & Readonly<{ rendered: RenderedPage | null }>;

const NovelPage = memo(function NovelPage({
  rendered,
  pageIndex,
  pageCount,
  pageSide,
  gridRow,
  showGrid,
  ruleCellCount,
  activeDiagnosticId,
  container,
  registerPage,
  registerDiagnostic,
  onDiagnosticSelect,
}: NovelPageProps) {
  const ruleCells = Array.from({ length: ruleCellCount }, (_, index) => (
    <span key={index} className="kgv-rule-cell" />
  ));

  const renderBand = ({
    diagnostic,
    offsetEm,
    advanceEm,
    lane,
    lanes,
    startsHere,
  }: DiagnosticBand) => {
    const bandStyle: BandStyle = {
      "--kgv-band-lane": lane,
      "--kgv-band-lanes": lanes,
      "--kgv-band-length": advanceEm,
      "--kgv-band-offset": offsetEm,
    };
    const active = diagnostic.id === activeDiagnosticId;
    const register: RefCallback<HTMLButtonElement> = (element) => {
      registerDiagnostic(diagnostic.id, element);
    };

    return (
      <span key={diagnostic.id}>
        <span
          className="kgv-diagnostic-band"
          data-diagnostic-id={diagnostic.id}
          data-diagnostic-severity={diagnostic.severity}
          data-diagnostic-active={active ? "" : undefined}
          data-diagnostic-continued={startsHere ? undefined : ""}
          style={bandStyle}
          aria-hidden="true"
        />
        {startsHere ? (
          <DiagnosticMarker
            diagnostic={diagnostic}
            container={container}
            style={bandStyle}
            register={register}
            onSelect={onDiagnosticSelect}
          />
        ) : null}
      </span>
    );
  };

  return (
    <section
      ref={(element) => {
        registerPage(pageIndex, element);
      }}
      data-page-index={pageIndex}
      data-page-side={pageSide}
      style={gridRow === undefined ? undefined : { gridRow }}
      data-grid={showGrid ? "visible" : "hidden"}
      className="kgv-page"
      aria-label={`${pageIndex + 1}ページ目、全${pageCount}ページ`}
      aria-busy={rendered === null ? true : undefined}
      data-offscreen={pageIndex > 0 ? "" : undefined}
    >
      <p className="kgv-visually-hidden kgv-page-text" data-text={rendered?.text ?? ""} />
      <span className="kgv-folio" aria-hidden="true" data-text={pageIndex + 1} />
      <div className="kgv-page-grid">
        {rendered?.stages.map(({ id: stageId, lines }) => (
          <div key={stageId} className="kgv-stage">
            {lines.map(({ id: lineId, bands, cells, marks, line }) => {
              // 前の段落が伸び縮みしても同じ要素を使えるよう、キーは行の中の位置にする
              const lineStart = line.range?.graphemes.start ?? 0;
              return (
                <div
                  key={lineId}
                  className="kgv-line"
                  data-break={line.break.kind}
                  data-padding={line.padding === true ? "" : undefined}
                  data-paragraph-end={line.paragraphEnd === true ? "" : undefined}
                >
                  {showGrid ? (
                    <span className="kgv-line-rules" aria-hidden="true">
                      {ruleCells}
                    </span>
                  ) : null}
                  <span className="kgv-line-text" aria-hidden="true">
                    {cells.map((cell) => {
                      if (cell.kind === "space") {
                        return (
                          <span
                            key={cell.range.graphemes.start - lineStart}
                            className="kgv-space"
                            data-suppressed={cell.suppressed ? "" : undefined}
                            style={
                              {
                                "--kgv-item-offset": cell.offsetEm,
                                "--kgv-item-advance": cell.advanceEm,
                              } as PositionedStyle
                            }
                          >
                            <span className="kgv-space-text">{cell.value}</span>
                          </span>
                        );
                      }
                      const found = cell.diagnostics;
                      const active = found.some(({ id }) => id === activeDiagnosticId);
                      const content = (
                        <span
                          key={cell.range.graphemes.start - lineStart}
                          className="kgv-cell"
                          data-disposition={cell.disposition}
                          data-presentation={cell.presentation}
                          data-diagnostic={found.length > 0 ? "" : undefined}
                          data-diagnostic-active={active ? "" : undefined}
                          data-diagnostic-severity={graphemeSeverity(found)}
                          style={
                            {
                              "--kgv-item-offset": cell.offsetEm,
                              "--kgv-item-advance": cell.advanceEm,
                            } as PositionedStyle
                          }
                        >
                          {wrapAnnotations(
                            annotationsForRange(line, cell.range),
                            cell.horizontal === null ? (
                              <span
                                lang={
                                  glyphOrientation(cell.drawnText, cell.presentation) === "sideways"
                                    ? "en"
                                    : "ja"
                                }
                                className={joinClassNames(
                                  "kgv-glyph",
                                  presentationClass(cell.drawnText, cell.presentation),
                                  cell.fallback &&
                                    glyphOrientation(cell.drawnText, cell.presentation) ===
                                      "upright" &&
                                    "kgv-glyph-fallback",
                                )}
                                data-text={
                                  cell.drawnText === cell.value ? undefined : cell.drawnText
                                }
                              >
                                {cell.drawnText !== cell.value ? (
                                  <span className="kgv-glyph-source">{cell.value}</span>
                                ) : glyphOrientation(cell.value, cell.presentation) ===
                                  "upright" ? (
                                  uprightText(cell.value)
                                ) : (
                                  cell.value
                                )}
                              </span>
                            ) : (
                              <TateChuYoko
                                value={cell.value}
                                horizontalText={cell.horizontal.text}
                                horizontalAdvanceEm={cell.horizontal.advanceEm}
                              />
                            ),
                          )}
                        </span>
                      );
                      return found.length > 0 ? (
                        <DiagnosticHover
                          key={cell.range.graphemes.start - lineStart}
                          diagnostics={found}
                          container={container}
                        >
                          {content}
                        </DiagnosticHover>
                      ) : (
                        content
                      );
                    })}
                  </span>
                  <span className="kgv-line-ruby" aria-hidden="true">
                    {line.annotations
                      .filter((annotation) => annotation.kind === "ruby")
                      .map(renderRuby)}
                  </span>
                  {marks.length > 0 ? (
                    <span className="kgv-line-emphasis" aria-hidden="true">
                      <span className="kgv-emphasis">
                        {marks.map(({ key, mark, placement }) => (
                          <span
                            key={key}
                            className="kgv-emphasis-mark"
                            data-side={placement.side}
                            style={decorationStyle(placement)}
                            data-text={mark}
                          />
                        ))}
                      </span>
                    </span>
                  ) : null}
                  {bands.length > 0 ? (
                    <span className="kgv-line-diagnostics">{bands.map(renderBand)}</span>
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
});

function NovelViewerRenderer({
  ref,
  composed,
  typography,
  diagnostics = NO_DIAGNOSTICS,
  activeDiagnosticId = null,
  zoom,
  fit = false,
  showGrid = true,
  spread = false,
  startPageSide = "right",
  ariaLabel = "小説プレビュー",
  className,
  onViewEvent,
  onDiagnosticSelect,
}: NovelViewerProps) {
  const { pages, geometry } = composed.layout;
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Array<HTMLElement | null>>([]);
  const diagnosticRefs = useRef(new Map<string, HTMLElement>());
  const pendingPageRef = useRef<number | null>(null);
  const pendingDiagnosticRef = useRef<string | null>(null);
  const [diagnosticRequests, setDiagnosticRequests] = useState(0);
  const visiblePageRef = useRef(0);
  const [visiblePage, setVisiblePage] = useState(0);
  const [uncontrolledZoom, setUncontrolledZoom] = useState(DEFAULT_ZOOM.value);
  const { max, min, step } = zoom ?? DEFAULT_ZOOM;
  const value = zoom?.value ?? uncontrolledZoom;
  const onChange = zoom?.onChange ?? setUncontrolledZoom;
  const selectedFont = FontPreset.of(composed.settings.appearance.fontPreset);
  const usesTypography = typography !== undefined;
  const fontFamily = usesTypography ? typography.fontFamily : selectedFont.family;
  const onFitChange = useEffectEvent((percent: number) => {
    onChange(percent);
  });
  const emitViewEvent = useEffectEvent((event: NovelViewEvent) => {
    onViewEvent?.(event);
  });

  const contents = useProgressivePages(pages, diagnostics, visiblePage);
  // 利用者が毎回新しい関数を渡しても、すべてのページを描き直さない
  const latestSelect = useRef(onDiagnosticSelect);
  useEffect(() => {
    latestSelect.current = onDiagnosticSelect;
  }, [onDiagnosticSelect]);
  const [handleDiagnosticSelect] = useState(() => (diagnostic: ManuscriptDiagnostic) => {
    latestSelect.current?.(diagnostic);
  });

  // まだ描いていないページの診断へは、そのページを先に描かせてから移動する
  const showDiagnostic = useEffectEvent((id: string) => {
    pendingDiagnosticRef.current = null;
    const element = diagnosticRefs.current.get(id);
    if (element !== undefined) {
      element.scrollIntoView({ block: "center", inline: "center" });
      return;
    }
    const target = diagnostics.find((diagnostic) => diagnostic.id === id);
    if (target === undefined) return;
    const page = pages.findIndex((candidate) => pageDiagnostics(candidate, [target]).length > 0);
    // 描いてあっても帯が無い診断は、待っても現れない
    if (page === -1 || contents[page]?.content?.diagnostics === diagnostics) return;
    pendingDiagnosticRef.current = id;
    setVisiblePage(page);
  });

  useImperativeHandle(
    ref,
    () => ({
      scrollToPage: (index: number) => {
        scrollPageIntoView(
          index,
          pages.length,
          { pages: pageRefs, pending: pendingPageRef, visible: visiblePageRef },
          setVisiblePage,
        );
      },
      scrollToDiagnostic: (id: string) => {
        pendingDiagnosticRef.current = id;
        setDiagnosticRequests((count) => count + 1);
      },
      getVisiblePage: () => visiblePageRef.current,
    }),
    [pages.length],
  );

  useEffect(() => {
    if (!fit) return;
    const viewport = viewportRef.current;
    if (viewport === null) return;
    const updateFitPercent = () => {
      const viewportStyle = getComputedStyle(viewport);
      const width =
        viewport.clientWidth -
        Number.parseFloat(viewportStyle.paddingInlineStart) -
        Number.parseFloat(viewportStyle.paddingInlineEnd);
      const height =
        viewport.clientHeight -
        Number.parseFloat(viewportStyle.paddingBlockStart) -
        Number.parseFloat(viewportStyle.paddingBlockEnd);
      onFitChange(
        fitZoom({
          viewportWidthPx: width,
          viewportHeightPx: height,
          paperWidthMm: geometry.paperWidthMm * (spread ? 2 : 1),
          paperHeightMm: geometry.paperHeightMm,
          min,
          max,
          step,
        }),
      );
    };
    updateFitPercent();
    const observer = new ResizeObserver(updateFitPercent);
    observer.observe(viewport);
    return () => {
      observer.disconnect();
    };
  }, [fit, geometry.paperHeightMm, geometry.paperWidthMm, max, min, spread, step]);

  useEffect(() => {
    const pending = pendingPageRef.current;
    if (pending === null) return;
    scrollPageIntoView(
      pending,
      pages.length,
      { pages: pageRefs, pending: pendingPageRef, visible: visiblePageRef },
      setVisiblePage,
    );
  }, [pages]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (viewport === null) return;
    const observer = new IntersectionObserver(
      (entries) => {
        let visible: IntersectionObserverEntry | undefined;
        for (const entry of entries) {
          if (
            entry.isIntersecting &&
            (visible === undefined || entry.intersectionRatio > visible.intersectionRatio)
          )
            visible = entry;
        }
        if (visible !== undefined) {
          const page = Number(visible.target.getAttribute("data-page-index"));
          visiblePageRef.current = page;
          setVisiblePage(page);
          emitViewEvent({ kind: "visible-page.change", page });
        }
      },
      { root: viewport, threshold: [0.25, 0.5, 0.75] },
    );
    for (const page of pageRefs.current) if (page !== null) observer.observe(page);
    return () => {
      observer.disconnect();
    };
  }, [pages]);

  useEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    // copy は選択範囲ではなくフォーカスのある要素に届くので、文書で受ける
    const onCopy = (event: ClipboardEvent) => {
      copyManuscriptText(event, root);
    };
    document.addEventListener("copy", onCopy);
    return () => {
      document.removeEventListener("copy", onCopy);
    };
  }, []);

  useEffect(() => {
    if (activeDiagnosticId !== null) pendingDiagnosticRef.current = activeDiagnosticId;
  }, [activeDiagnosticId, pages]);

  useEffect(() => {
    if (pendingDiagnosticRef.current !== null) showDiagnostic(pendingDiagnosticRef.current);
  }, [activeDiagnosticId, pages, contents, diagnosticRequests]);

  const style: NovelStyle = {
    "--kgv-cell-size": `${geometry.cellSizeMm * (value / 100)}mm`,
    "--kgv-line-gap": `${geometry.lineGapMm * (value / 100)}mm`,
    "--kgv-line-length": composed.settings.flow.lineLengthEm,
    "--kgv-stage-gap": `${geometry.stageGapMm * (value / 100)}mm`,
    "--kgv-margin-top": `${geometry.topMm * (value / 100)}mm`,
    "--kgv-margin-bottom": `${geometry.bottomMm * (value / 100)}mm`,
    "--kgv-margin-inner": `${geometry.innerMm * (value / 100)}mm`,
    "--kgv-margin-outer": `${geometry.outerMm * (value / 100)}mm`,
    "--kgv-manuscript-font": fontFamily,
    "--kgv-fallback-font": fallbackFontFamily(fontFamily),
    "--kgv-font-features": cssFontFeatures(selectedFont),
    "--kgv-western-kerning": selectedFont.rendering.westernKerning,
    "--kgv-font-synthesis": selectedFont.rendering.synthesis,
    "--kgv-page-height": `${geometry.paperHeightMm * (value / 100)}mm`,
    "--kgv-page-width": `${geometry.paperWidthMm * (value / 100)}mm`,
    "--kgv-folio-top": `${10 * (value / 100)}mm`,
  };
  const ruleCellCount = Math.ceil(composed.settings.flow.lineLengthEm);
  const registerPage = (pageIndex: number, element: HTMLElement | null) => {
    pageRefs.current[pageIndex] = element;
  };
  const registerDiagnostic = (id: string, element: HTMLButtonElement | null) => {
    if (element === null) diagnosticRefs.current.delete(id);
    else diagnosticRefs.current.set(id, element);
  };

  return (
    <div
      ref={rootRef}
      className={joinClassNames("kgv-viewer", className)}
      aria-label={ariaLabel}
      lang="ja"
      data-typography={usesTypography ? selectedFont.id : undefined}
    >
      <div ref={viewportRef} className="kgv-viewport">
        <div className="kgv-stack" data-spread={spread ? "" : undefined} style={style}>
          {contents.map(({ id, pageIndex, content }) => {
            return (
              <PageFrame
                key={id}
                content={content}
                pageIndex={pageIndex}
                pageCount={pages.length}
                pageSide={
                  pageIndex % 2 === 0 ? startPageSide : startPageSide === "right" ? "left" : "right"
                }
                gridRow={
                  spread
                    ? Math.floor((pageIndex + (startPageSide === "left" ? 1 : 0)) / 2) + 1
                    : undefined
                }
                showGrid={showGrid}
                ruleCellCount={ruleCellCount}
                activeDiagnosticId={activeDiagnosticId}
                container={rootRef}
                registerPage={registerPage}
                registerDiagnostic={registerDiagnostic}
                onDiagnosticSelect={handleDiagnosticSelect}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

// 診断だけが変わったときに組版をやり直さないよう、フックの戻り値として診断の変換と別のスコープに分ける
function useMeasuredComposition(
  parsed: NovelComposedManuscript["parsed"],
  settings: NovelComposedManuscript["settings"],
  typography: ReadyTypography,
) {
  "use memo";
  const prepared = typography.prepare(parsed);
  const composed = composeManuscript(prepared.parsed, {
    composer: typography.composer,
    settings,
  });
  return { prepared, composed };
}

function MeasuredNovelViewer(props: NovelViewerProps) {
  const state = useTypography(props.composed.settings.appearance.fontPreset);
  if (state.kind === "failed") return <TypographyStatus state={state} />;
  return <ComposedNovelViewer {...props} typography={state.typography} />;
}

function ComposedNovelViewer({
  typography,
  ...props
}: NovelViewerProps & Readonly<{ typography: ReadyTypography }>) {
  const { prepared, composed } = useMeasuredComposition(
    props.composed.parsed,
    props.composed.settings,
    typography,
  );
  if (!composed.ok) return <p role="alert">原稿を組版できませんでした。</p>;
  const diagnostics = props.diagnostics?.map((diagnostic) => ({
    ...diagnostic,
    range: prepared.mapRange(diagnostic.range),
  }));
  return (
    <NovelViewerRenderer
      {...props}
      composed={composed.value}
      typography={typography}
      diagnostics={diagnostics}
    />
  );
}

function AutomaticNovelViewer(props: NovelViewerProps) {
  const cache = use(TypographyContext);
  const viewer = (
    <Suspense fallback={<TypographyLoading />}>
      <MeasuredNovelViewer {...props} />
    </Suspense>
  );
  // 自前のキャッシュは書体を切り替えたときに作り直し、使わなくなった書体をすぐ解放する
  return cache === null ? (
    <TypographyProvider key={props.composed.settings.appearance.fontPreset}>
      {viewer}
    </TypographyProvider>
  ) : (
    viewer
  );
}

export function NovelViewer(props: NovelViewerProps) {
  const fontPreset = props.composed.settings.appearance.fontPreset;
  if (props.typography !== undefined && props.typography.fontPreset !== fontPreset)
    return <p role="alert">書体と組版設定が一致しません。</p>;
  if (props.typography !== undefined) return <NovelViewerRenderer {...props} />;
  return <AutomaticNovelViewer {...props} />;
}
