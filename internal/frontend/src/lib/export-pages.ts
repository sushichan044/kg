import { exportPageImages, exportPdf } from "@sushichan044/kg-viewer/export";
import type { ExportPageImagesOptions, MissingGlyph } from "@sushichan044/kg-viewer/export";
import { zipSync } from "fflate";

export type ExportRequest = Readonly<{
  composed: ExportPageImagesOptions["composed"];
  typography: ExportPageImagesOptions["typography"];
  startPageSide: "left" | "right";
  filename: string;
  output: Readonly<{ kind: "png" }> | Readonly<{ kind: "pdf"; bleedMm: number }>;
}>;

const REPORTED_GLYPHS = 5;

function describeMissingGlyphs(glyphs: readonly MissingGlyph[]): string {
  const reported = glyphs
    .slice(0, REPORTED_GLYPHS)
    .map(({ text, pages }) => `「${text}」（${(pages[0] ?? 0) + 1}ページ）`)
    .join("");
  const rest = glyphs.length - REPORTED_GLYPHS;
  return `選んだ書体に無い字があります。${reported}${rest > 0 ? `ほか${rest}字` : ""}`;
}

async function zipOfImages(options: ExportPageImagesOptions): Promise<Blob> {
  const digits = Math.max(3, String(options.composed.layout.pages.length).length);
  const entries: Record<string, Uint8Array> = {};
  for await (const { index, png } of exportPageImages(options))
    entries[`${String(index + 1).padStart(digits, "0")}.png`] = png;
  // PNG は圧縮済みなので、まとめるだけにする
  return new Blob([zipSync(entries, { level: 0 })], { type: "application/zip" });
}

function download(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

/**
 * すべてのページを、PNG の ZIP か 1 つの PDF にしてダウンロードする
 */
export async function exportPages(request: ExportRequest, signal: AbortSignal): Promise<void> {
  const { composed, typography, startPageSide, output } = request;
  const title = request.filename.replace(/\.[^.]+$/, "");
  if (output.kind === "png") {
    const archive = await zipOfImages({ composed, typography, startPageSide, signal });
    signal.throwIfAborted();
    download(archive, `${title}.zip`);
    return;
  }
  const pdf = await exportPdf({
    composed,
    typography,
    title,
    startPageSide,
    bleedMm: output.bleedMm,
    signal,
  });
  if (!pdf.ok) throw new Error(describeMissingGlyphs(pdf.error.glyphs));
  signal.throwIfAborted();
  download(new Blob([pdf.value], { type: "application/pdf" }), `${title}.pdf`);
}
