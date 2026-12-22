import type { BookContent, BookSettings } from "@sushichan044/kg-core";
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";

import { BookSession } from "./book-session";
import type { BookSnapshot } from "./book-session";
import { createMainThreadEngine, createWorkerEngine } from "./manuscript-engine";
import type { ManuscriptWorkerSource } from "./manuscript-engine";
import type { BookInput } from "./manuscript-pipeline";

export type UseBookOptions = Readonly<{
  book: BookInput;
  settings: BookSettings;
  /**
   * 柱、ノンブル、書き出しと扉の文字を決める関数 いつもメインスレッドで呼ぶ
   */
  content?: BookContent;
  /**
   * 組版を行う Worker、または Worker を作る関数
   * 省略するとメインスレッドで組版する
   */
  worker?: ManuscriptWorkerSource;
}>;

export type BookState = BookSnapshot & Readonly<{ retry: () => void }>;

const DEFAULT_CONTENT: BookContent = {};

/**
 * 本を parse から校正まで処理し、組版結果と診断を返す 結果の届き方は `useManuscript` と同じ
 *
 * `content` の関数は描画のたびに作り直してよい 決まった文字が変わったときだけ描き直す
 */
export function useBook({ book, settings, content = DEFAULT_CONTENT, worker }: UseBookOptions) {
  const [session] = useState(() => new BookSession());
  const snapshot = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot,
  );
  const createEngine = useEffectEvent(() => {
    const engine = worker === undefined ? createMainThreadEngine() : createWorkerEngine(worker);
    return { process: engine.processBook, dispose: engine.dispose };
  });
  // 関数は毎回作り直されうるので、Worker を渡したときだけ同一性で区別する
  const workerKey = typeof worker === "function" ? "factory" : (worker ?? "main");

  useEffect(() => session.connect(createEngine()), [session, workerKey]);
  useEffect(() => {
    session.request({ book, settings, content });
  }, [session, book, settings, content]);

  return { ...snapshot, retry: session.retry.bind(session) } satisfies BookState;
}
