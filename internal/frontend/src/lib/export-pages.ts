import { exportPageImages } from "@sushichan044/kg-viewer/export";
import type { ExportPageImagesOptions, PageImageFormat } from "@sushichan044/kg-viewer/export";
import { zipSync } from "fflate";

export type ExportRequest = Readonly<{
  composed: ExportPageImagesOptions["composed"];
  typography: ExportPageImagesOptions["typography"];
  startPageSide: "left" | "right";
  showPageNumber: boolean;
  startPageNumber: number;
  bleedMm: number;
  format: PageImageFormat;
  filename: string;
}>;

/**
 * すべてのページの画像を、1 つの ZIP にしてダウンロードする
 */
export async function exportPages(
  { filename, ...options }: ExportRequest,
  signal: AbortSignal,
): Promise<void> {
  const digits = Math.max(3, String(options.composed.layout.pages.length).length);
  const entries: Record<string, Uint8Array> = {};
  for await (const { index, bytes } of exportPageImages({ ...options, signal }))
    entries[`${String(index + 1).padStart(digits, "0")}.${options.format}`] = bytes;
  // PNG は圧縮済みなので、まとめるだけにする
  const archive = new Blob([zipSync(entries, { level: options.format === "png" ? 0 : 6 })], {
    type: "application/zip",
  });
  signal.throwIfAborted();

  const url = URL.createObjectURL(archive);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filename.replace(/\.[^.]+$/, "")}.zip`;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}
