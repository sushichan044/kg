import { FontPreset } from "@sushichan044/kg-core";
import type { NovelComposedManuscript } from "@sushichan044/kg-core";
import type { CSSProperties } from "react";

import { cssFontFeatures } from "./typography-profile";

type PageStyle = CSSProperties & {
  "--kgv-mm": string;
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
  "--kgv-folio-size": string;
  "--kgv-folio-top": string;
};

// 同梱フォントに無い字は、先頭のフォントを除いた並びで描く
// 同梱フォントと代替フォントが同じ行に混ざると、縦組ではベースラインの合わせ方の差が左右のずれになる
function fallbackFontFamily(family: string): string {
  const separator = family.indexOf(",");
  return separator === -1 ? family : family.slice(separator + 1).trim();
}

type Geometry = NovelComposedManuscript["layout"]["geometry"];

/**
 * ノンブルの大きさと、仕上がりの天から測った上端の位置
 *
 * 本文との間を全角 1 字分空ける（JLReq の柱とノンブルの既定）。そうすると本文よりも紙の端に
 * 近くなる狭い余白では、断ち落とされないように余白の中央に置く
 */
export function folioPlacement({ cellSizeMm, topMm }: Geometry): Readonly<{
  sizeMm: number;
  topMm: number;
}> {
  const sizeMm = Math.min(cellSizeMm * 0.7, topMm);
  const spareMm = topMm - sizeMm;
  return { sizeMm, topMm: spareMm - Math.min(cellSizeMm, spareMm / 2) };
}

/**
 * ページの寸法と書体を決める CSS 変数。ページの祖先に置く。`zoom` は百分率
 *
 * `bleedMm` の幅だけ、仕上がりの外へ四方に紙を広げる。本文とノンブルの、仕上がりの端からの位置は変わらない
 */
export function pageStyle(
  { settings, layout: { geometry } }: NovelComposedManuscript,
  fontFamily: string,
  zoom: number,
  bleedMm = 0,
): PageStyle {
  const font = FontPreset.of(settings.appearance.fontPreset);
  const mm = (length: number) => `${length * (zoom / 100)}mm`;
  const folio = folioPlacement(geometry);
  return {
    "--kgv-mm": mm(1),
    "--kgv-cell-size": mm(geometry.cellSizeMm),
    "--kgv-line-gap": mm(geometry.lineGapMm),
    "--kgv-line-length": settings.flow.lineLengthEm,
    "--kgv-stage-gap": mm(geometry.stageGapMm),
    "--kgv-margin-top": mm(geometry.topMm + bleedMm),
    "--kgv-margin-bottom": mm(geometry.bottomMm + bleedMm),
    "--kgv-margin-inner": mm(geometry.innerMm + bleedMm),
    "--kgv-margin-outer": mm(geometry.outerMm + bleedMm),
    "--kgv-manuscript-font": fontFamily,
    "--kgv-fallback-font": fallbackFontFamily(fontFamily),
    "--kgv-font-features": cssFontFeatures(font),
    "--kgv-western-kerning": font.rendering.westernKerning,
    "--kgv-font-synthesis": font.rendering.synthesis,
    "--kgv-page-height": mm(geometry.paperHeightMm + bleedMm * 2),
    "--kgv-page-width": mm(geometry.paperWidthMm + bleedMm * 2),
    "--kgv-folio-size": mm(folio.sizeMm),
    "--kgv-folio-top": mm(folio.topMm + bleedMm),
  };
}

/**
 * ページを綴じる向きで決まる、紙を置く側
 */
export function pageSideAt(index: number, startPageSide: "left" | "right"): "left" | "right" {
  if (index % 2 === 0) return startPageSide;
  return startPageSide === "right" ? "left" : "right";
}
