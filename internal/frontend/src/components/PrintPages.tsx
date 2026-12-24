import { ManuscriptPage } from "@sushichan044/kg-viewer";
import type { ManuscriptPageProps } from "@sushichan044/kg-viewer";
import { useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";

type PrintPagesProps = Pick<ManuscriptPageProps, "composed" | "typography"> &
  Readonly<{ startPageSide: "left" | "right" }>;

/**
 * ブラウザーの印刷に、画面の代わりに原稿のページだけを渡す
 *
 * 全ページの描画は重いので、印刷が始まるまで何も描かない
 */
export function PrintPages({ composed, typography, startPageSide }: PrintPagesProps) {
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    // ブラウザーは beforeprint が終わるとすぐに紙面を作るので、その場で描き終える
    const start = () => {
      flushSync(() => {
        setPrinting(true);
      });
    };
    const finish = () => {
      setPrinting(false);
    };
    window.addEventListener("beforeprint", start);
    window.addEventListener("afterprint", finish);
    return () => {
      window.removeEventListener("beforeprint", start);
      window.removeEventListener("afterprint", finish);
    };
  }, []);

  if (!printing) return null;
  const { pages, geometry } = composed.layout;
  return createPortal(
    <div className="print-pages">
      <style>{`@page { size: ${geometry.paperWidthMm}mm ${geometry.paperHeightMm}mm; margin: 0; }`}</style>
      {pages.map((_, index) => (
        <ManuscriptPage
          // ページは番号でしか区別できない
          // eslint-disable-next-line react/no-array-index-key
          key={index}
          composed={composed}
          typography={typography}
          index={index}
          startPageSide={startPageSide}
          showGrid={false}
        />
      ))}
    </div>,
    document.body,
  );
}
