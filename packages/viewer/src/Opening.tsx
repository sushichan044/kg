import type { ComposedOpening } from "@sushichan044/kg-core";
import { memo } from "react";
import type { CSSProperties, RefObject } from "react";

import { renderLineContent } from "./line-content";
import { renderLine } from "./rendered-page";

type OpeningLineStyle = CSSProperties & {
  "--kgv-opening-scale": number;
  "--kgv-opening-inline-offset": number;
  "--kgv-opening-block-offset": number;
  "--kgv-line-length": number;
};

type OpeningProps = Readonly<{
  opening: ComposedOpening;
  container: RefObject<HTMLDivElement | null>;
}>;

/**
 * 書き出しや扉の題と著者名。原稿の文字ではないので、本文の選択とコピーには含めない。
 */
export const Opening = memo(function Opening({ opening, container }: OpeningProps) {
  return (
    <div className="kgv-opening" aria-hidden="true">
      {opening.lines.map(({ line, scale, inlineOffsetEm, blockOffsetEm }) => {
        const style: OpeningLineStyle = {
          "--kgv-opening-scale": scale,
          "--kgv-opening-inline-offset": inlineOffsetEm,
          "--kgv-opening-block-offset": blockOffsetEm,
          "--kgv-line-length": line.inlineSizeEm,
        };
        return (
          <div key={blockOffsetEm} className="kgv-opening-line" style={style}>
            {renderLineContent(renderLine(line, "opening", []), null, container)}
          </div>
        );
      })}
    </div>
  );
});
