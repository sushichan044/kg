import type { ManuscriptDiagnostic, TextEdit } from "@sushichan044/kg-core";
import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { Mapping } from "@tiptap/pm/transform";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { trackComposition } from "./composition-tracker";
import type { CompositionTracker } from "./composition-tracker";
import {
  insertSource,
  readManuscript,
  replaceManuscript,
  resolvePositions,
} from "./manuscript-document";
import type { ManuscriptOutput, ManuscriptResults } from "./manuscript-session";

export type SourceDiagnostics = Readonly<{
  /**
   * 指摘を作った原稿
   */
  source: string;
  diagnostics: readonly ManuscriptDiagnostic[];
}>;

export type HoveredDiagnostics = Readonly<{
  /**
   * 指摘の印の要素 吹き出しの位置決めに使う
   */
  anchor: Element;
  diagnostics: readonly ManuscriptDiagnostic[];
  /**
   * 吹き出しにポインターが乗っている間は true を渡して、印から離れても閉じないようにする
   */
  onHold: (held: boolean) => void;
}>;

export type ManuscriptDiagnosticsOptions = Readonly<{
  /**
   * 組版と校正の結果 `useManuscript` の `results` を渡すと、新しい結果が届くたびに指摘に印を付ける
   * 省略したときは setManuscriptDiagnostics で渡す
   */
  results: ManuscriptResults | null;
  /**
   * 指摘の印にポインターが乗ると、その指摘を渡して呼ぶ 離れるか印が変わると null を渡す
   */
  onHover: (hovered: HoveredDiagnostics | null) => void;
}>;

declare module "@tiptap/core" {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- TipTap のコマンドは宣言のマージで足す
  interface Commands<ReturnType> {
    kgvManuscriptDiagnostics: {
      /**
       * 指摘に印を付ける
       * 指摘が今の内容と違う原稿に対するものなら、位置が合わないので何もしない
       */
      setManuscriptDiagnostics: (next: SourceDiagnostics) => ReturnType;
      clearManuscriptDiagnostics: () => ReturnType;
      /**
       * 指摘の範囲を選択し、見える位置までスクロールする
       */
      selectManuscriptDiagnostic: (id: string) => ReturnType;
      /**
       * 指摘の `fix`、無ければ `suggestion` を本文に適用する
       * 指摘のあとで直す部分が書き換えられていれば、何もしない
       */
      fixManuscriptDiagnostic: (id: string) => ReturnType;
      /**
       * 自動で直せる指摘をまとめて直す 1 回の取り消しで元に戻せる
       * `results` を渡していないときや、直すところが無いときは、何もしない
       */
      fixAllManuscriptDiagnostics: () => ReturnType;
    };
  }
}

type Span = Readonly<{ from: number; to: number }>;

// replaced は、指摘のあとで本文が書き換えられていないことを確かめるために持つ
type MarkedEdit = Span & Readonly<{ replaced: string; text: string }>;

type DiagnosticMark = Span &
  Readonly<{ diagnostic: ManuscriptDiagnostic; edit: MarkedEdit | null }>;

// ポインターが印から吹き出しまで動くのを待つ時間
const HOVER_CLOSE_DELAY_MS = 200;

// marks は指摘の検索に、decorations は描画に使う
// Decoration に指摘を持たせると、校正し直すたびに ProseMirror がすべて別物とみなして DOM を作り直す
type DiagnosticMarks = Readonly<{ marks: readonly DiagnosticMark[]; decorations: DecorationSet }>;

const NO_MARKS: DiagnosticMarks = { marks: [], decorations: DecorationSet.empty };

const diagnosticsKey = new PluginKey<DiagnosticMarks>("kgvManuscriptDiagnostics");

function toDecoration({ from, to, diagnostic }: DiagnosticMark): Decoration {
  const { severity } = diagnostic;
  if (from < to)
    return Decoration.inline(from, to, {
      class: "kgv-editor-diagnostic",
      "data-diagnostic-severity": severity,
    });
  return Decoration.widget(
    from,
    () => {
      const point = document.createElement("span");
      point.className = "kgv-editor-diagnostic kgv-editor-point";
      point.dataset["diagnosticSeverity"] = severity;
      point.setAttribute("aria-hidden", "true");
      return point;
    },
    { key: `kgv-editor-point-${severity}` },
  );
}

function marksFor(doc: Node, { source, diagnostics }: SourceDiagnostics): DiagnosticMarks | null {
  const positions = resolvePositions(source, doc);
  if (positions === null) return null;
  const editOf = ({ range, text }: TextEdit): MarkedEdit => {
    const { from, to } = positions.rangeAt(range.start, range.end);
    return { from, to, replaced: doc.textBetween(from, to, "\n"), text };
  };
  const marks = diagnostics.map((diagnostic) => {
    const { start, end } = diagnostic.range.source;
    const edit = diagnostic.fix ?? diagnostic.suggestion;
    return {
      ...positions.rangeAt(start, end),
      diagnostic,
      edit: edit === undefined ? null : editOf(edit),
    };
  });
  return { marks, decorations: DecorationSet.create(doc, marks.map(toDecoration)) };
}

function mapSpan<T extends Span>(span: T, mapping: Mapping): T | null {
  if (span.from === span.to) {
    const { pos, deleted } = mapping.mapResult(span.from);
    return deleted ? null : { ...span, from: pos, to: pos };
  }
  const from = mapping.map(span.from, 1);
  const to = mapping.map(span.to, -1);
  return from < to ? { ...span, from, to } : null;
}

function mapMarks(marks: readonly DiagnosticMark[], mapping: Mapping): DiagnosticMark[] {
  return marks.flatMap((mark) => {
    const mapped = mapSpan(mark, mapping);
    if (mapped === null) return [];
    return [{ ...mapped, edit: mark.edit === null ? null : mapSpan(mark.edit, mapping) }];
  });
}

function replaceMarks(transaction: Transaction, next: DiagnosticMarks): Transaction {
  return transaction.setMeta(diagnosticsKey, next).setMeta("addToHistory", false);
}

function diagnosticsAt(state: EditorState, position: number): ManuscriptDiagnostic[] {
  const marks = diagnosticsKey.getState(state)?.marks ?? [];
  return marks
    .filter(({ from, to }) => from === position || (from < position && position < to))
    .map(({ diagnostic }) => diagnostic);
}

type ManuscriptDiagnosticsStorage = {
  composition: CompositionTracker | null;
  // 変換中に届いた指摘 変換中に DOM を作り替えると IME の変換が途切れるので、確定まで待たせる
  // 古い原稿への指摘があとから届いても、確定後の原稿に合うものを使えるよう、すべて残す
  waiting: readonly SourceDiagnostics[];
};

/**
 * 校正の指摘を本文に表示する TipTap の拡張
 * 次の校正結果が届くまで、印は編集に合わせて動く
 */
export const ManuscriptDiagnostics = Extension.create<
  ManuscriptDiagnosticsOptions,
  ManuscriptDiagnosticsStorage
>({
  name: "kgvManuscriptDiagnostics",
  addOptions: () => ({ results: null, onHover: () => {} }),
  addStorage: () => ({ composition: null, waiting: [] }),

  addCommands() {
    return {
      setManuscriptDiagnostics:
        (next) =>
        ({ tr, dispatch }) => {
          if (this.storage.composition?.isActive() === true) {
            if (dispatch) this.storage.waiting = [...this.storage.waiting, next];
            return true;
          }
          const marks = marksFor(tr.doc, next);
          if (marks === null) return false;
          if (dispatch) replaceMarks(tr, marks);
          return true;
        },
      clearManuscriptDiagnostics:
        () =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            this.storage.waiting = [];
            replaceMarks(tr, NO_MARKS);
          }
          return true;
        },
      selectManuscriptDiagnostic:
        (id) =>
        ({ tr, state, dispatch }) => {
          const mark = diagnosticsKey
            .getState(state)
            ?.marks.find(({ diagnostic }) => diagnostic.id === id);
          if (mark === undefined) return false;
          if (dispatch)
            tr.setSelection(TextSelection.create(tr.doc, mark.from, mark.to)).scrollIntoView();
          return true;
        },
      fixManuscriptDiagnostic:
        (id) =>
        ({ tr, state, dispatch }) => {
          const edit = diagnosticsKey
            .getState(state)
            ?.marks.find(({ diagnostic }) => diagnostic.id === id)?.edit;
          if (edit === undefined || edit === null) return false;
          const { from, to, replaced, text } = edit;
          if (tr.doc.textBetween(from, to, "\n") !== replaced) return false;
          if (dispatch) insertSource(tr, from, to, text);
          return true;
        },
      fixAllManuscriptDiagnostics:
        () =>
        ({ tr, dispatch }) => {
          const { source } = readManuscript(tr.doc);
          const fixed = this.options.results?.fixSource(source) ?? null;
          if (fixed === null || fixed === source) return false;
          if (dispatch) replaceManuscript(tr, fixed);
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const composition = trackComposition(() => {
      const { waiting } = this.storage;
      this.storage.waiting = [];
      for (const next of waiting) this.editor.commands.setManuscriptDiagnostics(next);
    });
    this.storage.composition = composition;

    let shown: ManuscriptOutput | null = null;
    const showLatest = () => {
      const output = this.options.results?.getSnapshot().output ?? null;
      if (output === null || output === shown) return;
      shown = output;
      this.editor.commands.setManuscriptDiagnostics({
        source: output.composed.parsed.source,
        diagnostics: output.diagnostics,
      });
    };

    let hovered: Element | null = null;
    let closing: ReturnType<typeof setTimeout> | undefined;
    // React は、本文から離れたことより先に、吹き出しに乗ったことを知らせる
    let held = false;
    const close = () => {
      clearTimeout(closing);
      if (hovered === null) return;
      hovered = null;
      this.options.onHover(null);
    };
    const closeLater = () => {
      clearTimeout(closing);
      closing = setTimeout(close, HOVER_CLOSE_DELAY_MS);
    };
    const onHold = (next: boolean) => {
      held = next;
      if (held) clearTimeout(closing);
      else closeLater();
    };
    const hover = (target: EventTarget | null) => {
      held = false;
      const anchor = target instanceof Element ? target.closest(".kgv-editor-diagnostic") : null;
      if (anchor === null) {
        if (hovered !== null) closeLater();
        return;
      }
      clearTimeout(closing);
      if (anchor === hovered) return;
      hovered = anchor;
      const { state, view } = this.editor;
      this.options.onHover({
        anchor,
        diagnostics: diagnosticsAt(state, view.posAtDOM(anchor, 0)),
        onHold,
      });
    };

    return [
      new Plugin<DiagnosticMarks>({
        key: diagnosticsKey,
        state: {
          init: () => NO_MARKS,
          apply(transaction, current) {
            const next = transaction.getMeta(diagnosticsKey) as DiagnosticMarks | undefined;
            if (next !== undefined) return next;
            if (!transaction.docChanged) return current;
            return {
              marks: mapMarks(current.marks, transaction.mapping),
              decorations: current.decorations.map(transaction.mapping, transaction.doc),
            };
          },
        },
        props: {
          decorations: (state) => diagnosticsKey.getState(state)?.decorations,
          handleDOMEvents: {
            ...composition.handleDOMEvents,
            pointerover: (_view, event) => {
              if (event.pointerType !== "touch") hover(event.target);
              return false;
            },
            pointerleave: (_view, event) => {
              if (event.pointerType !== "touch" && !held) hover(null);
              return false;
            },
            pointerup: (_view, event) => {
              if (event.pointerType === "touch") hover(event.target);
              return false;
            },
          },
        },
        view: () => {
          let destroyed = false;
          const unsubscribe = this.options.results?.subscribe(showLatest);
          // エディタより先に届いた結果を表示する この時点では view を作っている途中なので、終わるまで待つ
          queueMicrotask(() => {
            if (!destroyed) showLatest();
          });
          return {
            // 印が変わると anchor が文書から外れることがある
            update: (view, previous) => {
              if (diagnosticsKey.getState(view.state) !== diagnosticsKey.getState(previous))
                close();
            },
            destroy: () => {
              destroyed = true;
              unsubscribe?.();
              composition.dispose();
              close();
            },
          };
        },
      }),
    ];
  },
});
