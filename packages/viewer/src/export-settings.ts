export type ExportFormat = "pdf" | "png" | "bmp";

/**
 * 書き出すファイルだけを変える設定 プレビューには効かない
 */
export type ExportSettings = Readonly<{
  format: ExportFormat;
  /**
   * 仕上がりの外に四方へ足す塗り足しの幅
   */
  bleedMm: 0 | 3 | 5;
}>;

export const ExportSettings = {
  formats: ["pdf", "png", "bmp"],
  bleeds: [0, 3, 5],
  defaults: { format: "png", bleedMm: 0 },
} as const satisfies Readonly<{
  formats: readonly ExportFormat[];
  bleeds: ReadonlyArray<ExportSettings["bleedMm"]>;
  defaults: ExportSettings;
}>;
