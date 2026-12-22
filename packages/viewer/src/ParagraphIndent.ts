import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { canSplit } from "@tiptap/pm/transform";

import { trackComposition } from "./composition-tracker";

const INDENT = "　";

export type ParagraphIndentOptions = Readonly<{
  /**
   * 段落の先頭にあるとき、字下げをしない文字
   *
   * `《` と `[` はルビや傍点の記法の始まりにも使うので、既定には含めない
   */
  openingBrackets: string;
}>;

// 自動で入れた字下げの位置 利用者が自分で入れた空白は取り除かないように区別する
type AutoIndent = number | null;

const indentKey = new PluginKey<AutoIndent>("kgvParagraphIndent");

function splitWithIndent(state: EditorState, openingBrackets: string): Transaction | null {
  const { tr } = state;
  if (!state.selection.empty) tr.deleteSelection();
  const { $from } = tr.selection;
  if ($from.parent.type.name !== "paragraph" || !canSplit(tr.doc, $from.pos)) return null;

  const { parent } = $from;
  const before = parent.textBetween(0, $from.parentOffset, "", " ");
  const after = parent.textBetween($from.parentOffset, parent.content.size, "", " ");
  const start = $from.start();

  if (before === INDENT && after === "" && indentKey.getState(state) === start) {
    tr.delete(start, start + INDENT.length);
  }
  tr.split(tr.selection.from);

  const next = tr.selection.from;
  // 段落の先頭で改行したときは、既にある段落を下へ送るだけなので手を加えない
  const pushedDown = before === "" && after !== "";
  const opening = after.charAt(0);
  const indented = opening !== "" && ` \t${INDENT}${openingBrackets}`.includes(opening);
  if (!pushedDown && !indented) {
    tr.insertText(INDENT, next);
    tr.setSelection(TextSelection.create(tr.doc, next + INDENT.length));
    tr.setMeta(indentKey, next);
  }
  return tr.scrollIntoView();
}

/**
 * 自動で字下げした段落が括弧で始まったら、字下げを取り除く
 */
function removeIndentBeforeBracket(
  state: EditorState,
  openingBrackets: string,
): Transaction | null {
  const start = indentKey.getState(state);
  if (start === null || start === undefined) return null;
  const { parent } = state.doc.resolve(start);
  const text = parent.textBetween(0, Math.min(2, parent.content.size), "", " ");
  if (text.length < 2 || !text.startsWith(INDENT)) return null;
  if (!openingBrackets.includes(text.charAt(1))) return null;
  return state.tr.delete(start, start + INDENT.length).setMeta(indentKey, null);
}

/**
 * 改行すると次の段落を全角スペースで字下げする TipTap の拡張
 */
export const ParagraphIndent = Extension.create<ParagraphIndentOptions>({
  name: "kgvParagraphIndent",
  addOptions: () => ({ openingBrackets: "「『（〈【〝“" }),

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state, view } = this.editor;
        const transaction = splitWithIndent(state, this.options.openingBrackets);
        if (transaction === null) return false;
        view.dispatch(transaction);
        return true;
      },
    };
  },

  addProseMirrorPlugins() {
    const { openingBrackets } = this.options;
    const composition = trackComposition(() => {
      const { state, view } = this.editor;
      const transaction = removeIndentBeforeBracket(state, openingBrackets);
      if (transaction !== null) view.dispatch(transaction);
    });
    return [
      new Plugin<AutoIndent>({
        key: indentKey,
        state: {
          init: () => null,
          apply(transaction, current) {
            const next = transaction.getMeta(indentKey) as AutoIndent | undefined;
            if (next !== undefined) return next;
            if (current === null || !transaction.docChanged) return current;
            const { pos, deleted } = transaction.mapping.mapResult(current, -1);
            return deleted ? null : pos;
          },
        },
        props: { handleDOMEvents: composition.handleDOMEvents },
        // 変換中に文書を書き換えると変換が途切れるので、確定を待つ
        appendTransaction: (transactions, _previous, state) =>
          !composition.isActive() && transactions.some(({ docChanged }) => docChanged)
            ? removeIndentBeforeBracket(state, openingBrackets)
            : null,
        view: () => ({ destroy: composition.dispose }),
      }),
    ];
  },
});
