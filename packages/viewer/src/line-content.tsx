import type { DiagnosticSeverity, ManuscriptDiagnostic } from "@sushichan044/kg-core";
import type { RefObject } from "react";

import { annotationsForRange, decorationStyle, renderRuby, wrapAnnotations } from "./annotations";
import type { PositionedStyle } from "./annotations";
import { DiagnosticHover } from "./DiagnosticHover";
import { renderGlyph } from "./glyphs";
import type { RenderedLine } from "./rendered-page";

function graphemeSeverity(
  diagnostics: readonly ManuscriptDiagnostic[],
): DiagnosticSeverity | undefined {
  if (diagnostics.length === 0) return undefined;
  return diagnostics.some(({ severity }) => severity === "error") ? "error" : "warning";
}

/**
 * 行の文字、ルビ、圏点。行の箱は呼び出し側が置く。
 */
export function renderLineContent(
  { line, cells, marks }: RenderedLine,
  activeDiagnosticId: string | null,
  container: RefObject<HTMLDivElement | null>,
) {
  // 前の段落が伸び縮みしても同じ要素を使えるよう、キーは行の中の位置にする
  const lineStart = line.range?.graphemes.start ?? 0;
  return (
    <>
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
              {wrapAnnotations(annotationsForRange(line, cell.range), renderGlyph(cell))}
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
        {line.annotations.filter((annotation) => annotation.kind === "ruby").map(renderRuby)}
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
    </>
  );
}
