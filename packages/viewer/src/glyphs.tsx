import type { PresentationKind } from "@sushichan044/kg-core";
import { resolveGlyphOrientation } from "@sushichan044/kg-core/plugin";
import type { GlyphOrientation } from "@sushichan044/kg-core/plugin";
import type { CSSProperties, ReactNode } from "react";

import { generatedUpright } from "./annotations";
import { joinClassNames } from "./class-names";
import type { RenderedCell } from "./rendered-page";
import { splitUprightHalfwidth } from "./upright-halfwidth";

type TateChuYokoStyle = CSSProperties & {
  "--kgv-tate-chu-yoko-scale": number;
  "--kgv-tate-chu-yoko-source-scale"?: number;
};

// mixed は CSS の text-orientation に任せず、計測と同じ resolveGlyphOrientation で字ごとに固定する
export function glyphOrientation(
  value: string,
  kind: PresentationKind,
): GlyphOrientation | undefined {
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

/**
 * こま 1 つ分の字を、測った向きと幅のとおりに描く。
 *
 * 原稿の字数だけ呼ぶので、React の管理する数を増やさないようコンポーネントにはしない。
 */
export function renderGlyph(cell: RenderedCell): ReactNode {
  if (cell.horizontal !== null)
    return (
      <TateChuYoko
        value={cell.value}
        horizontalText={cell.horizontal.text}
        horizontalAdvanceEm={cell.horizontal.advanceEm}
      />
    );
  const orientation = glyphOrientation(cell.drawnText, cell.presentation);
  return (
    <span
      lang={orientation === "sideways" ? "en" : "ja"}
      className={joinClassNames(
        "kgv-glyph",
        presentationClass(cell.drawnText, cell.presentation),
        cell.fallback && orientation === "upright" && "kgv-glyph-fallback",
      )}
      data-text={cell.drawnText === cell.value ? undefined : cell.drawnText}
    >
      {cell.drawnText !== cell.value ? (
        <span className="kgv-glyph-source">{cell.value}</span>
      ) : orientation === "upright" ? (
        uprightText(cell.value)
      ) : (
        cell.value
      )}
    </span>
  );
}

/**
 * こま 1 つ分の、原稿に無い字を描く。選択範囲とコピーに入らないよう、生成コンテンツにする。
 */
export function renderGeneratedGlyph({
  drawnText,
  presentation,
  horizontal,
  fallback,
}: RenderedCell): ReactNode {
  if (horizontal !== null)
    return (
      <span
        lang="ja"
        className="kgv-glyph kgv-glyph-tate-chu-yoko"
        data-text={horizontal.text}
        style={
          { "--kgv-tate-chu-yoko-scale": Math.min(1, 1 / horizontal.advanceEm) } as TateChuYokoStyle
        }
      />
    );
  const orientation = glyphOrientation(drawnText, presentation);
  return (
    <span
      lang={orientation === "sideways" ? "en" : "ja"}
      className={joinClassNames(
        "kgv-glyph",
        presentationClass(drawnText, presentation),
        fallback && orientation === "upright" && "kgv-glyph-fallback",
      )}
      {...(orientation === "upright" ? generatedUpright(drawnText) : { "data-text": drawnText })}
    />
  );
}
