import type { ComposedOpening, ManuscriptDiagnostic } from "@sushichan044/kg-core";
import { memo } from "react";
import type { CSSProperties, RefCallback, RefObject } from "react";

import { DiagnosticMarker } from "./DiagnosticMarker";
import { renderLineContent } from "./line-content";
import { Opening } from "./Opening";
import type { PageContent } from "./progressive-pages";
import { linesText, renderPage } from "./rendered-page";
import type { DiagnosticBand, RenderedPage } from "./rendered-page";

type BandStyle = CSSProperties & {
  "--kgv-band-lane": number;
  "--kgv-band-lanes": number;
  "--kgv-band-length": number;
  "--kgv-band-offset": number;
};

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
  pageSide: "left" | "right";
  // 本では、柱とノンブルを版面からの距離で並べて置く
  kind: "manuscript" | "book";
  runningHead: string | null;
  folio: string | null;
  opening: ComposedOpening | null;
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
export const NovelPage = memo(function NovelPage({
  content,
  activeDiagnosticId,
  ...props
}: NovelPageProps) {
  const rendered = useRenderedPage(content);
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
  pageSide,
  kind,
  runningHead,
  folio,
  opening,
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

  const folioElement =
    folio === null ? null : <span className="kgv-folio" aria-hidden="true" data-text={folio} />;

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
      <p
        className="kgv-visually-hidden kgv-page-text"
        data-text={
          opening === null
            ? (rendered?.text ?? "")
            : [linesText(opening.lines.map(({ line }) => line)), rendered?.text ?? ""].join("\n")
        }
      />
      {kind === "book" ? (
        <div className="kgv-page-header" aria-hidden="true">
          {folioElement}
          {runningHead === null ? null : (
            <span className="kgv-running-head" data-text={runningHead} />
          )}
        </div>
      ) : (
        folioElement
      )}
      {opening === null ? null : <Opening opening={opening} container={container} />}
      <div className="kgv-page-grid">
        {rendered?.stages.map(({ id: stageId, lines }) => (
          <div key={stageId} className="kgv-stage">
            {lines.map((rendered, lineIndex) => {
              const { id: lineId, bands, line } = rendered;
              // 段抜きの題の下に、本文の罫線を通さない
              const underOpening =
                opening !== null &&
                lineIndex >= opening.reserved.start &&
                lineIndex < opening.reserved.end;
              return (
                <div
                  key={lineId}
                  className="kgv-line"
                  data-break={line.break.kind}
                  data-padding={line.padding === true ? "" : undefined}
                  data-paragraph-end={line.paragraphEnd === true ? "" : undefined}
                >
                  {showGrid && !underOpening ? (
                    <span className="kgv-line-rules" aria-hidden="true">
                      {ruleCells}
                    </span>
                  ) : null}
                  {renderLineContent(rendered, activeDiagnosticId, container)}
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
