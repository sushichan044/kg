import type { CSSProperties, ReactNode } from "react";

import { annotationsForRange, renderDecorations, wrapAnnotations } from "./annotations";
import type { PositionedStyle } from "./annotations";
import { renderGeneratedGlyph } from "./glyphs";
import type { RenderedFrame } from "./rendered-page";

type FrameStyle = CSSProperties & { "--kgv-cell-size": string };

const mm = (length: number) => `calc(var(--kgv-mm) * ${length})`;

/**
 * 本文の版面の右上を基準に、文字の枠を描く。読み上げには、ページの本文と一緒に渡す。
 */
export function renderTextFrame(
  { rightMm, topMm, cellSizeMm, linePitchMm, lines }: RenderedFrame,
  index: number,
): ReactNode {
  const style: FrameStyle = {
    "--kgv-cell-size": mm(cellSizeMm),
    top: mm(topMm),
    right: mm(rightMm),
  };
  return (
    <div key={`frame:${index}`} className="kgv-text-frame" style={style} aria-hidden="true">
      {lines.map(({ id, line, cells, marks, offsetEm }, lineIndex) => (
        <div
          key={id}
          className="kgv-text-frame-line"
          style={{ top: mm(offsetEm * cellSizeMm), right: mm(lineIndex * linePitchMm) }}
        >
          <span className="kgv-line-text">
            {cells.map((cell) =>
              cell.kind === "space" ? null : (
                <span
                  key={cell.range.graphemes.start}
                  className="kgv-cell"
                  style={
                    {
                      "--kgv-item-offset": cell.offsetEm,
                      "--kgv-item-advance": cell.advanceEm,
                    } as PositionedStyle
                  }
                >
                  {wrapAnnotations(
                    annotationsForRange(line, cell.range),
                    renderGeneratedGlyph(cell),
                  )}
                </span>
              ),
            )}
          </span>
          {renderDecorations(line, marks)}
        </div>
      ))}
    </div>
  );
}
