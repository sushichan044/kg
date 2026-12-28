import { ManuscriptResult } from "@sushichan044/kg-core";
import type { NovelComposedManuscript } from "@sushichan044/kg-core";
import { snapdom } from "@zumer/snapdom";
import { strToU8, zipSync } from "fflate";
import {
  callWithAbort,
  closeWorker,
  connectWorker,
  transfer,
  WorkerClosedError,
} from "kg-worker-rpc";
import { createElement, createRef } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { exportPdf } from "./export-pdf";
import type { PdfExportError } from "./export-pdf";
import type { ExportFormat } from "./export-settings";
import type { PageEncoderApi } from "./export.worker";
import { ManuscriptPage } from "./ManuscriptPage";
import { PAGE_IMAGE_DPI } from "./page-image";
import type { PageImageColor, PageImageFormat } from "./page-image";
import { pageStem, pageText } from "./page-text";
import type { RenderTypography } from "./typography";

export type ExportPageImagesOptions = Readonly<{
  /**
   * 原稿全体の組版結果
   */
  composed: NovelComposedManuscript;
  /**
   * 組版に使った書体
   */
  typography: RenderTypography;
  /**
   * 書き出すページ 0 から数える 既定はすべてのページ
   */
  pages?: readonly number[];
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
   * 仕上がりの外に四方へ足す塗り足しの幅 既定は 0 で、画像は仕上がりの大きさになる
   */
  bleedMm?: number;
  /**
   * 画像の形式 既定は `"png"`
   */
  format?: PageImageFormat;
  /**
   * 画像の色 既定は白黒 2 値の `"monochrome"`
   */
  color?: PageImageColor;
  /**
   * 画像にする直前に、紙の要素とページの番号を受け取る 題名などを描き足すのに使う
   */
  decoratePage?: (paper: HTMLElement, index: number) => void;
  /**
   * 書き出しを途中でやめるためのシグナル
   */
  signal?: AbortSignal;
}>;

export type PageImage = Readonly<{
  /**
   * ページの番号 0 から数える
   */
  index: number;
  /**
   * 600 dpi の画像ファイルの中身
   */
  bytes: Uint8Array<ArrayBuffer>;
}>;

type PageSize = Readonly<{ width: number; height: number }>;

/**
 * 画面の外に 1 ページずつ描く場所
 */
function createStage({
  composed,
  typography,
  startPageSide,
  showPageNumber,
  startPageNumber,
  bleedMm = 0,
  decoratePage,
}: ExportPageImagesOptions) {
  const host = document.createElement("div");
  host.inert = true;
  host.style.cssText = "position:fixed;top:0;left:-200vw;pointer-events:none";
  document.body.append(host);
  const root = createRoot(host);
  const paper = createRef<HTMLDivElement>();
  return {
    draw: (index: number): HTMLElement => {
      flushSync(() => {
        root.render(
          createElement(ManuscriptPage, {
            // ページごとに要素を作り直し、描き足したものを次のページに残さない
            key: index,
            composed,
            typography,
            index,
            showGrid: false,
            bleedMm,
            ref: paper,
            ...(startPageSide === undefined ? {} : { startPageSide }),
            ...(showPageNumber === undefined ? {} : { showPageNumber }),
            ...(startPageNumber === undefined ? {} : { startPageNumber }),
          }),
        );
      });
      if (paper.current === null) throw new Error("ページを準備できませんでした");
      decoratePage?.(paper.current, index);
      return paper.current;
    },
    dispose: () => {
      root.unmount();
      host.remove();
    },
  };
}

async function rasterize(
  paper: HTMLElement,
  typography: RenderTypography,
  { width, height }: PageSize,
): Promise<ArrayBuffer> {
  const canvas = await snapdom.toCanvas(paper, {
    width,
    height,
    dpr: 1,
    backgroundColor: "#ffffff",
    embedFonts: true,
    localFonts: typography.fontFaces.map((face) => ({ ...face })),
  });
  try {
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context === null || canvas.width !== width || canvas.height !== height)
      throw new Error("このブラウザでは必要な解像度の画像を生成できませんでした");
    return context.getImageData(0, 0, width, height).data.buffer;
  } finally {
    // 次のページを描く前に、数十 MB ある画素を手放す
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * ページを 1 枚ずつ画像にして、できた順に渡す
 *
 * 受け取る側が次を求めるまで次のページは描かない。途中でループを抜けても、後片付けは済む
 */
export async function* exportPageImages(
  options: ExportPageImagesOptions,
): AsyncGenerator<PageImage, void, undefined> {
  const {
    composed,
    typography,
    bleedMm = 0,
    format = "png",
    color = "monochrome",
    signal = new AbortController().signal,
  } = options;
  if (!Number.isFinite(bleedMm) || bleedMm < 0)
    throw new RangeError("bleedMm must be a non-negative finite number");
  const { pages, geometry } = composed.layout;
  const size: PageSize = {
    width: Math.round(((geometry.paperWidthMm + bleedMm * 2) * PAGE_IMAGE_DPI) / 25.4),
    height: Math.round(((geometry.paperHeightMm + bleedMm * 2) * PAGE_IMAGE_DPI) / 25.4),
  };
  signal.throwIfAborted();
  await document.fonts.ready;
  signal.throwIfAborted();

  const client = connectWorker<PageEncoderApi>(
    new Worker(new URL("./export.worker.ts", import.meta.url), { type: "module" }),
  );
  const stage = createStage(options);
  // ネイティブの Symbol.dispose が無いブラウザーでも確実に止めるため、`using` ではなく try/finally を使う
  try {
    for (const index of options.pages ?? pages.keys()) {
      const paper = stage.draw(index);
      // 1 ページずつ描くと、600 dpi で必要になるキャンバスのメモリを抑えられる
      // eslint-disable-next-line no-await-in-loop
      const pixels = await rasterize(paper, typography, size);
      // eslint-disable-next-line no-await-in-loop
      const bytes = await callWithAbort(client, signal, async (remote) =>
        remote.encode(transfer(pixels, [pixels]), size, { format, color }),
      );
      yield { index, bytes };
      signal.throwIfAborted();
    }
  } catch (error) {
    // Worker の読み込み失敗や異常終了の英語のメッセージを、そのまま画面に出させない
    if (error instanceof WorkerClosedError)
      throw new Error("画像を書き出す処理が停止しました", { cause: error });
    throw error;
  } finally {
    stage.dispose();
    closeWorker(client);
  }
}

export type ExportManuscriptOptions = Omit<
  ExportPageImagesOptions,
  "color" | "decoratePage" | "format" | "pages"
> &
  Readonly<{
    format: ExportFormat;
    /**
     * 画像にするページ 0 から数える `null` なら全ページを ZIP にまとめる PDF はいつも全ページ
     */
    page: number | null;
    /**
     * PDF に書き込む文書の題名
     */
    title: string;
    /**
     * 画像が 1 ページできるたびに、できた枚数と全体の枚数を受け取る
     */
    onProgress?: (done: number, total: number) => void;
  }>;

export type ExportedManuscript = Readonly<{
  file: Blob;
  /**
   * ファイル名の後ろに付ける、`.pdf` や `_003.png` のような文字
   */
  suffix: string;
}>;

/**
 * 原稿を、1 つの PDF、全ページの画像と代替テキストの ZIP、1 ページの画像のどれかにする
 */
export async function exportManuscript({
  format,
  page,
  title,
  onProgress,
  ...options
}: ExportManuscriptOptions): Promise<ManuscriptResult<ExportedManuscript, PdfExportError>> {
  if (format === "pdf") {
    const pdf = await exportPdf({ ...options, title });
    if (!pdf.ok) return pdf;
    return ManuscriptResult.succeed({
      file: new Blob([pdf.value], { type: "application/pdf" }),
      suffix: ".pdf",
    });
  }

  const { composed } = options;
  const count = composed.layout.pages.length;
  const images = exportPageImages({
    ...options,
    format,
    ...(page === null ? {} : { pages: [page] }),
  });
  const entries: Record<string, Uint8Array> = {};
  let done = 0;
  for await (const { index, bytes } of images) {
    const stem = pageStem(index, count);
    if (page !== null)
      return ManuscriptResult.succeed({
        file: new Blob([bytes], { type: `image/${format}` }),
        suffix: `_${stem}.${format}`,
      });
    entries[`${stem}.${format}`] = bytes;
    entries[`${stem}.alt.txt`] = strToU8(pageText(composed, index));
    done += 1;
    onProgress?.(done, count);
  }
  // PNG は圧縮済みなので、まとめるだけにする
  const archive = zipSync(entries, { level: format === "png" ? 0 : 6 });
  return ManuscriptResult.succeed({
    file: new Blob([archive], { type: "application/zip" }),
    suffix: ".zip",
  });
}

export { exportPdf } from "./export-pdf";
export type { ExportPdfOptions, MissingGlyph } from "./export-pdf";
export { PdfExportError } from "./export-pdf";
export type { PageImageColor, PageImageFormat } from "./page-image";
