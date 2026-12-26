import type { DiagnosticSeverity, ManuscriptDiagnostic } from "@sushichan044/kg-core";
import { memo, useState } from "react";
import type { CSSProperties, RefObject } from "react";

import { annotationsForRange, decorationStyle, renderRuby, wrapAnnotations } from "./annotations";
import type { PositionedStyle } from "./annotations";
import { DiagnosticHover } from "./DiagnosticHover";
import { DiagnosticMarker } from "./DiagnosticMarker";
import { renderGlyph } from "./glyphs";
import { drawsSame } from "./page-content";
import type { PageContent } from "./page-content";
import { renderPage } from "./rendered-page";
import type { DiagnosticBand, RenderedPage } from "./rendered-page";

type BandStyle = CSSProperties & {
  "--kgv-band-lane": number;
  "--kgv-band-lanes": number;
  "--kgv-band-length": number;
  "--kgv-band-offset": number;
};

function graphemeSeverity(
  diagnostics: readonly ManuscriptDiagnostic[],
): DiagnosticSeverity | undefined {
  if (diagnostics.length === 0) return undefined;
  return diagnostics.some(({ severity }) => severity === "error") ? "error" : "warning";
}

// React Compiler はフックの戻り値を変更されない値として扱う。フックを通さないと、
// ページの内容を作る処理が描画のスコープにまとめられ、選択中の診断が変わるたびに作り直される。
function useRenderedPage(content: PageContent | null): RenderedPage | null {
  // フックを呼ばないフックは、指示しないとコンパイルの対象にならない。
  "use memo";
  return content === null ? null : renderPage(content);
}

type NovelPageProps = Readonly<{
  content: PageContent | null;
  pageIndex: number;
  pageCount: number;
  /**
   * ノンブル 描かないときは `null`
   */
  pageNumber: number | null;
  pageSide: "left" | "right";
  gridRow: number | undefined;
  showGrid: boolean;
  ruleCellCount: number;
  activeDiagnosticId: string | null;
  container: RefObject<HTMLDivElement | null>;
  registerPage: (pageIndex: number, element: HTMLElement) => () => void;
  registerDiagnostic: (pageIndex: number, id: string, element: HTMLElement) => () => void;
  onDiagnosticSelect: (diagnostic: ManuscriptDiagnostic) => void;
}>;

// ページの数だけ並ぶので、組版結果の一部だけが変わったときに残りのページを描き直さない
export const NovelPage = memo(function NovelPage({
  content,
  activeDiagnosticId,
  ...props
}: NovelPageProps) {
  const [drawn, setDrawn] = useState(content);
  const next = drawsSame(drawn, content) ? drawn : content;
  if (next !== drawn) setDrawn(next);
  const rendered = useRenderedPage(next);
  return (
    <PageBody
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

type PageBodyProps = Omit<NovelPageProps, "content"> & Readonly<{ rendered: RenderedPage | null }>;

const PageBody = memo(function PageBody({
  rendered,
  pageIndex,
  pageCount,
  pageNumber,
  pageSide,
  gridRow,
  showGrid,
  ruleCellCount,
  activeDiagnosticId,
  container,
  registerPage,
  registerDiagnostic,
  onDiagnosticSelect,
}: PageBodyProps) {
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
    const register = (element: HTMLButtonElement) =>
      registerDiagnostic(pageIndex, diagnostic.id, element);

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
      ref={(element: HTMLElement) => registerPage(pageIndex, element)}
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
      {pageNumber === null ? null : (
        <span className="kgv-folio" aria-hidden="true" data-text={pageNumber} />
      )}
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
                            renderGlyph(cell),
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
