import type { NovelComposedManuscript } from "@sushichan044/kg-core";
import { ManuscriptPage } from "@sushichan044/kg-viewer";
import type { RenderTypography } from "@sushichan044/kg-viewer";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";

export type ExportRequest = Readonly<{
  composed: NovelComposedManuscript;
  typography: RenderTypography;
  startPageSide: "left" | "right";
  filename: string;
}>;

type ExportJobProps = Readonly<{
  request: ExportRequest;
  onFinish: (error: string | null) => void;
}>;

// React Compiler は import() 式を扱えないので、コンポーネントの外に置く
const loadExportPages = () => import("../lib/export-pages");

export function ExportJob({ request, onFinish }: ExportJobProps) {
  const paperRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const finish = useEffectEvent((error: string | null) => {
    onFinish(error);
  });

  useEffect(() => {
    const controller = new AbortController();
    const drawPage = (next: number) => {
      flushSync(() => {
        setIndex(next);
      });
      return paperRef.current;
    };
    void loadExportPages()
      .then(({ exportPages }) => {
        controller.signal.throwIfAborted();
        return exportPages(
          drawPage,
          request.composed,
          request.typography,
          request.filename,
          controller.signal,
        );
      })
      .then(() => {
        if (!controller.signal.aborted) finish(null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          finish(error instanceof Error ? error.message : "画像を生成できませんでした");
      });
    return () => {
      controller.abort();
    };
  }, [request]);

  return (
    <div className="export-pages" aria-hidden="true">
      <ManuscriptPage
        composed={request.composed}
        typography={request.typography}
        index={index}
        startPageSide={request.startPageSide}
        showGrid={false}
        ref={paperRef}
      />
    </div>
  );
}
