import type { ManuscriptDiagnostic } from "@sushichan044/kg-core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorState } from "@tiptap/pm/state";
import type { Mapping } from "@tiptap/pm/transform";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { EditorView } from "@tiptap/pm/view";

import { sourcePositionResolver } from "./manuscript-document";

type DiagnosticMark = Readonly<{ from: number; to: number; diagnostic: ManuscriptDiagnostic }>;

// marks は指摘の検索に、decorations は描画に使う
// Decoration に指摘を持たせると、校正し直すたびに ProseMirror がすべて別物とみなして DOM を作り直す
type DiagnosticMarks = Readonly<{ marks: readonly DiagnosticMark[]; decorations: DecorationSet }>;

const NO_MARKS: DiagnosticMarks = { marks: [], decorations: DecorationSet.empty };

const diagnosticsKey = new PluginKey<DiagnosticMarks>("kgvDiagnostics");

function toDecoration({ from, to, diagnostic }: DiagnosticMark): Decoration {
  const className = `kgv-editor-diagnostic kgv-editor-${diagnostic.severity}`;
  if (from < to) return Decoration.inline(from, to, { class: className });
  return Decoration.widget(
    from,
    () => {
      const point = document.createElement("span");
      point.className = `${className} kgv-editor-point`;
      point.setAttribute("aria-hidden", "true");
      return point;
    },
    { key: className },
  );
}

function mapMarks(marks: readonly DiagnosticMark[], mapping: Mapping): DiagnosticMark[] {
  return marks.flatMap((mark) => {
    if (mark.from === mark.to) {
      const { pos, deleted } = mapping.mapResult(mark.from);
      return deleted ? [] : [{ ...mark, from: pos, to: pos }];
    }
    const from = mapping.map(mark.from, 1);
    const to = mapping.map(mark.to, -1);
    return from < to ? [{ ...mark, from, to }] : [];
  });
}

/**
 * 指摘の範囲に印を付けるプラグイン
 * 次の校正結果が届くまで、印は編集に合わせて動く
 */
export function diagnosticsPlugin(): Plugin<DiagnosticMarks> {
  return new Plugin<DiagnosticMarks>({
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
    },
  });
}

function replaceMarks(view: EditorView, next: DiagnosticMarks): void {
  view.dispatch(view.state.tr.setMeta(diagnosticsKey, next).setMeta("addToHistory", false));
}

export function clearDiagnostics(view: EditorView): void {
  if (diagnosticsKey.getState(view.state) !== NO_MARKS) replaceMarks(view, NO_MARKS);
}

/**
 * 印を置き換える
 * 指摘が編集前の原稿に対するものなら、位置が合わないので今の印を残す
 */
export function showDiagnostics(
  view: EditorView,
  source: string,
  diagnostics: readonly ManuscriptDiagnostic[],
): void {
  const { doc } = view.state;
  const positionAt = sourcePositionResolver(source, doc);
  if (positionAt === null) return;
  const marks = diagnostics.map((diagnostic) => ({
    from: positionAt(diagnostic.range.source.start),
    to: positionAt(diagnostic.range.source.end),
    diagnostic,
  }));
  replaceMarks(view, { marks, decorations: DecorationSet.create(doc, marks.map(toDecoration)) });
}

export function diagnosticsAt(state: EditorState, position: number): ManuscriptDiagnostic[] {
  const marks = diagnosticsKey.getState(state)?.marks ?? [];
  return marks
    .filter(({ from, to }) => from === position || (from < position && position < to))
    .map(({ diagnostic }) => diagnostic);
}

export function diagnosticRange(
  state: EditorState,
  id: string,
): Readonly<{ from: number; to: number }> | undefined {
  return diagnosticsKey.getState(state)?.marks.find(({ diagnostic }) => diagnostic.id === id);
}
