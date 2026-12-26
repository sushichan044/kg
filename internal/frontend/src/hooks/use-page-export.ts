import { useEffect, useRef, useState } from "react";

import type { ExportRequest } from "../lib/export-pages";

// 書き出しの処理は、使うときに読み込む
// React Compiler は import() 式を扱えないので、フックの外に置く
async function runExport(request: ExportRequest, signal: AbortSignal): Promise<void> {
  const { exportPages } = await import("../lib/export-pages");
  await exportPages(request, signal);
}

export type PageExport = Readonly<{
  exporting: boolean;
  /**
   * 直前の書き出しが失敗した理由 失敗していなければ空
   */
  error: string;
  start: (request: ExportRequest) => void;
}>;

/**
 * ページの書き出し 画面が閉じられたら途中でやめる
 */
export function usePageExport(): PageExport {
  const controllerRef = useRef<AbortController | null>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const start = (request: ExportRequest) => {
    const controller = new AbortController();
    controllerRef.current = controller;
    setExporting(true);
    setError("");
    runExport(request, controller.signal)
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        const reason = cause instanceof Error ? cause.message : "ページを書き出せませんでした";
        const { output } = request;
        const name = output.kind === "pdf" ? "PDF" : output.format.toUpperCase();
        setError(`${name} を書き出せませんでした: ${reason}`);
      })
      .finally(() => {
        setExporting(false);
      });
  };

  return { exporting, error, start };
}
