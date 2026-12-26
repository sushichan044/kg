import type { NovelComposedManuscript } from "@sushichan044/kg-core";
import type { Ref } from "react";

import { NovelPage } from "./NovelPage";
import { pageContentAt } from "./page-content";
import { pageSideAt, pageStyle } from "./page-style";
import type { RenderTypography } from "./typography";

export type ManuscriptPageProps = Readonly<{
  /**
   * 原稿全体の組版結果 ノンブルと左右の余白は、この中での位置で決まる
   */
  composed: NovelComposedManuscript;
  /**
   * 組版に使った書体
   */
  typography: RenderTypography;
  /**
   * 描くページ 0 から数える
   */
  index: number;
  /**
   * 1 ページ目を置く側 既定は `"right"`
   */
  startPageSide?: "left" | "right";
  /**
   * ノンブルを描く 既定は `true`
   */
  showPageNumber?: boolean;
  /**
   * 1 ページ目のノンブル 既定は `1`
   */
  startPageNumber?: number;
  /**
   * 原稿用紙のような罫線を描く 既定は `true`
   */
  showGrid?: boolean;
  /**
   * 仕上がりの外に四方へ足す塗り足しの幅 既定は 0 で、紙は仕上がりの大きさになる
   */
  bleedMm?: number;
  /**
   * 紙の要素 塗り足しを含む紙と同じ大きさで、影は付かない
   */
  ref?: Ref<HTMLDivElement>;
}>;

// 診断を描かないので、ビューアーとのやり取りは要らない
const NO_INTERACTION = {
  activeDiagnosticId: null,
  container: { current: null },
  registerPage: () => () => {},
  registerDiagnostic: () => () => {},
  onDiagnosticSelect: () => {},
};

/**
 * 原稿の 1 ページだけを、その場で描く
 */
export function ManuscriptPage({
  composed,
  typography,
  index,
  startPageSide = "right",
  showPageNumber = true,
  startPageNumber = 1,
  showGrid = true,
  bleedMm = 0,
  ref,
}: ManuscriptPageProps) {
  const { pages } = composed.layout;
  const content = pageContentAt(composed.layout, index);
  if (content === undefined) return null;
  if (typography.fontPreset !== composed.settings.appearance.fontPreset)
    return <p role="alert">書体と組版設定が一致しません。</p>;
  return (
    <div
      ref={ref}
      className="kgv-sheet"
      lang="ja"
      data-typography={typography.fontPreset}
      style={pageStyle(composed, typography.fontFamily, 100, bleedMm)}
    >
      <NovelPage
        {...NO_INTERACTION}
        content={content}
        pageIndex={index}
        pageCount={pages.length}
        pageNumber={showPageNumber ? startPageNumber + index : null}
        pageSide={pageSideAt(index, startPageSide)}
        gridRow={undefined}
        showGrid={showGrid}
        ruleCellCount={Math.ceil(composed.settings.flow.lineLengthEm)}
      />
    </div>
  );
}
