import { ComposeBookError } from "@sushichan044/kg-core";
import type { BookContent, BookSettings, ComposedBook } from "@sushichan044/kg-core";
import type { ProofreadError } from "@sushichan044/kg-core/lint";
import { arrangeBook, BookOutline, resolveOpenings } from "@sushichan044/kg-core/transfer";

import type { Engine } from "./manuscript-engine";
import type {
  BookDiagnostic,
  BookInput,
  BookRequest,
  BookFailure,
  ProcessedBook,
} from "./manuscript-pipeline";
import { ManuscriptSession } from "./manuscript-session";
import type { ManuscriptSessionDeps, ManuscriptSnapshot } from "./manuscript-session";
import type { RenderTypography } from "./typography";

export type BookOutput = Readonly<{
  composed: ComposedBook;
  diagnostics: readonly BookDiagnostic[];
  /**
   * 校正だけが失敗したときの理由 複数のセクションで失敗したときは最初のもの
   */
  proofreadFailure: ProofreadError | null;
  typography: RenderTypography;
}>;

export type BookSnapshot = ManuscriptSnapshot<BookOutput, BookFailure>;

export type BookSessionInput = Readonly<{
  book: BookInput;
  settings: BookSettings;
  content: BookContent;
}>;

type ComposedParts = NonNullable<
  ReturnType<ManuscriptSession<BookRequest, ProcessedBook, BookFailure>["getSnapshot"]>["output"]
>;

function sameArrangement(left: ComposedBook, right: ComposedBook): boolean {
  return (
    left.outline === right.outline &&
    left.parts === right.parts &&
    JSON.stringify([left.settings, left.pages]) === JSON.stringify([right.settings, right.pages])
  );
}

/**
 * 本を部分ごとの組版に分けて任せ、届いた結果をページに並べる
 *
 * 柱などの文字を決める関数は Worker に渡せないので、組版の前と後にこちら側で呼ぶ
 * 関数が作り直されても、決まった文字が同じなら組み直しも通知もしない
 */
export class BookSession {
  readonly #parts: ManuscriptSession<BookRequest, ProcessedBook, BookFailure>;
  readonly #listeners = new Set<() => void>();
  #input: BookSessionInput | null = null;
  #openingError: ComposeBookError | null = null;
  #arranged: Readonly<{ parts: ComposedParts; output: BookOutput }> | null = null;
  #snapshot: BookSnapshot = { output: null, pending: false, failure: null };

  constructor(deps: ManuscriptSessionDeps = {}) {
    this.#parts = new ManuscriptSession(deps);
    this.#parts.subscribe(() => {
      this.#refresh();
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly getSnapshot = (): BookSnapshot => this.#snapshot;

  connect(engine: Engine<BookRequest, ProcessedBook, BookFailure>): () => void {
    return this.#parts.connect(engine);
  }

  retry(): void {
    this.#parts.retry();
  }

  request(input: BookSessionInput): void {
    this.#input = input;
    const outline = BookOutline.of(input.book);
    const openings = resolveOpenings(outline, input.content);
    this.#openingError = openings.ok ? null : openings.error;
    if (openings.ok)
      this.#parts.request({
        outline,
        parts: input.book.parts.map((part, index) => {
          const opening = openings.value[index] ?? [];
          return part.kind === "title-page"
            ? { kind: part.kind, opening }
            : { kind: part.kind, source: part.source, notation: part.notation, opening };
        }),
        settings: input.settings.composition,
      });
    this.#refresh();
  }

  #arrange(parts: ComposedParts, input: BookSessionInput): ComposeBookError | null {
    const { composition } = parts;
    // 用紙や書体を変えた直後は、届いている部分がまだ前の設定で組まれている
    const arranged = arrangeBook(parts.outline, parts.parts, {
      settings: { ...input.settings, composition },
      content: input.content,
    });
    if (!arranged.ok) return arranged.error;
    const previous = this.#arranged;
    if (previous?.parts === parts && sameArrangement(previous.output.composed, arranged.value))
      return null;
    const { diagnostics, proofreadFailure, typography } = parts;
    this.#arranged = {
      parts,
      output: { composed: arranged.value, diagnostics, proofreadFailure, typography },
    };
    return null;
  }

  #refresh(): void {
    const parts = this.#parts.getSnapshot();
    const arrangementError =
      parts.output === null || this.#input === null
        ? null
        : this.#arrange(parts.output, this.#input);
    const error = this.#openingError ?? arrangementError;
    const failure: BookFailure | null = error === null ? parts.failure : { stage: "book", error };
    const next: BookSnapshot = {
      output: this.#arranged?.output ?? null,
      pending: parts.pending,
      failure,
    };
    const { output, pending, failure: shown } = this.#snapshot;
    // 描画のたびに呼ばれるので、変わらないときに知らせると描画が止まらなくなる
    if (output === next.output && pending === next.pending && sameFailure(shown, failure)) return;
    this.#snapshot = next;
    for (const listener of this.#listeners) listener();
  }
}

function sameFailure(left: BookFailure | null, right: BookFailure | null): boolean {
  if (left === right) return true;
  // 関数が投げる例外は毎回別のオブジェクトになる
  return (
    left?.stage === "book" &&
    right?.stage === "book" &&
    ComposeBookError.describe(left.error) === ComposeBookError.describe(right.error)
  );
}
