import type {
  BookContent,
  BookSettings,
  ComposeBookError,
  ComposedBook,
  ManuscriptResult,
} from "@sushichan044/kg-core";
import type { ProofreadError } from "@sushichan044/kg-core/lint";
import { arrangeBook, BookOutline, resolveOpenings } from "@sushichan044/kg-core/transfer";
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";

import { createMainThreadEngine, createWorkerEngine } from "./manuscript-engine";
import type { ManuscriptWorkerSource } from "./manuscript-engine";
import type {
  BookDiagnostic,
  BookFailure,
  BookInput,
  BookRequest,
  ProcessedBook,
} from "./manuscript-pipeline";
import { ManuscriptSession } from "./manuscript-session";
import type { ManuscriptSnapshot } from "./manuscript-session";
import type { RenderTypography } from "./typography";

export type UseBookOptions = Readonly<{
  book: BookInput;
  settings: BookSettings;
  /**
   * 柱、ノンブル、書き出しと扉の文字を決める関数
   * 描画中にメインスレッドで呼ぶので、副作用を持たせない
   */
  content?: BookContent;
  /**
   * 組版を行う Worker、または Worker を作る関数
   * 省略するとメインスレッドで組版する
   */
  worker?: ManuscriptWorkerSource;
}>;

export type BookOutput = Readonly<{
  composed: ComposedBook;
  diagnostics: readonly BookDiagnostic[];
  /**
   * 校正だけが失敗したときの理由 複数のセクションで失敗したときは最初のもの
   */
  proofreadFailure: ProofreadError | null;
  typography: RenderTypography;
}>;

export type BookState = ManuscriptSnapshot<BookOutput, BookFailure> &
  Readonly<{ retry: () => void }>;

const DEFAULT_CONTENT: BookContent = {};

function requestOf(
  book: BookInput,
  settings: BookSettings,
  content: BookContent,
): Readonly<{ request: BookRequest | null; error: ComposeBookError | null }> {
  const outline = BookOutline.of(book);
  const openings = resolveOpenings(outline, content);
  if (!openings.ok) return { request: null, error: openings.error };
  const parts = book.parts.map((part, index) => {
    const opening = openings.value[index] ?? [];
    return part.kind === "title-page"
      ? { kind: part.kind, opening }
      : { kind: part.kind, source: part.source, notation: part.notation, opening };
  });
  return { request: { outline, parts, settings: settings.composition }, error: null };
}

/**
 * 柱かノンブルを決められないときは、本文のプレビューを残すために、どちらも置かずに並べる
 */
function arrange(
  { outline, parts, composition }: ProcessedBook,
  bookSettings: BookSettings,
  content: BookContent,
): Readonly<{ composed: ComposedBook | null; error: ComposeBookError | null }> {
  // 用紙や書体を変えた直後は、届いている部分がまだ前の設定で組まれている
  const settings = { ...bookSettings, composition };
  const valueOf = (result: ManuscriptResult<ComposedBook, ComposeBookError>) =>
    result.ok ? result.value : null;
  const arranged = arrangeBook(outline, parts, { settings, content });
  if (arranged.ok) return { composed: arranged.value, error: null };
  const bare = arrangeBook(outline, parts, {
    settings,
    content: { runningHead: () => null, folio: () => null },
  });
  return { composed: valueOf(bare), error: arranged.error };
}

/**
 * 本を parse から校正まで処理し、組版結果と診断を返す 結果の届き方は `useManuscript` と同じ
 *
 * `content` の関数は Worker に渡せない 書き出しの文字は要求に入れ、柱とノンブルは届いた結果に描画中に付ける
 */
export function useBook({
  book,
  settings,
  content = DEFAULT_CONTENT,
  worker,
}: UseBookOptions): BookState {
  const [session] = useState(
    () => new ManuscriptSession<BookRequest, ProcessedBook, BookFailure>(),
  );
  const { output, pending, failure } = useSyncExternalStore(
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
  const { request, error: openingError } = requestOf(book, settings, content);

  useEffect(() => session.connect(createEngine()), [session, workerKey]);
  useEffect(() => {
    // 同じ内容の要求はセッションが捨てるので、描画のたびに作り直されてもよい
    if (request !== null) session.request(request);
  }, [session, request]);

  const arranged = output === null ? null : arrange(output, settings, content);
  const error = openingError ?? arranged?.error ?? null;
  return {
    output:
      output === null || arranged?.composed == null
        ? null
        : {
            composed: arranged.composed,
            diagnostics: output.diagnostics,
            proofreadFailure: output.proofreadFailure,
            typography: output.typography,
          },
    pending,
    failure: error === null ? failure : { stage: "book", error },
    retry: session.retry.bind(session),
  };
}
