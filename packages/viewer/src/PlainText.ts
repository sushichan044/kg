import { Extension } from "@tiptap/core";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

import { readManuscript, replaceManuscript, sourceSlice } from "./manuscript-document";

declare module "@tiptap/core" {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- TipTap のコマンドは宣言のマージで足す
  interface Commands<ReturnType> {
    kgvPlainText: {
      /**
       * 本文を原稿に合わせる 変わった部分だけを置き換えるので、カーソルは動かない
       */
      setManuscriptSource: (source: string) => ReturnType;
    };
  }
}

function writeSelection(view: EditorView, event: ClipboardEvent): boolean {
  if (view.state.selection.empty || event.clipboardData === null) return false;
  const { text } = view.serializeForClipboard(view.state.selection.content());
  event.preventDefault();
  event.clipboardData.clearData();
  event.clipboardData.setData("text/plain", text);
  return true;
}

/**
 * エディタの内容をプレーンテキストとして扱う TipTap の拡張
 *
 * 1 段落を 1 行とし、入力、コピー、貼り付け、ドロップのどれでも文字と改行をそのまま保つ
 * TipTap の既定は書式付きの文章を前提にしている
 * 記号の入力を見出しやリストに変え、コピーでは段落の間に空行を足し、貼り付けでは続く改行を 1 つの区切りにまとめる
 */
export const PlainText = Extension.create({
  name: "kgvPlainText",
  // StarterKit の改行のキーより先に受け取る
  priority: 1000,

  onBeforeCreate() {
    // 利用者が使う規則を選んでいるときは、それに従う
    const { options } = this.editor;
    if (options.enableInputRules === true) options.enableInputRules = false;
    if (options.enablePasteRules === true) options.enablePasteRules = false;
  },

  addCommands: () => ({
    setManuscriptSource:
      (source) =>
      ({ tr, dispatch }) => {
        if (dispatch) replaceManuscript(tr, source);
        return true;
      },
  }),

  // 段落の中の改行は 1 行 1 段落の対応を崩すので、改行のキーはすべて段落を分ける
  addKeyboardShortcuts() {
    const enter = () => {
      const { view } = this.editor;
      const event = new KeyboardEvent("keydown", { key: "Enter" });
      return view.someProp("handleKeyDown", (handle) => handle(view, event)) ?? false;
    };
    return { "Shift-Enter": enter, "Mod-Enter": enter };
  },

  addProseMirrorPlugins: () => [
    new Plugin({
      props: {
        clipboardTextSerializer: ({ content }, { state }) =>
          readManuscript(state.schema.topNodeType.create(null, content)).source,
        handleDOMEvents: {
          copy: writeSelection,
          cut(view, event) {
            if (!view.editable || !writeSelection(view, event)) return false;
            view.dispatch(
              view.state.tr.deleteSelection().scrollIntoView().setMeta("uiEvent", "cut"),
            );
            return true;
          },
        },
        // 書式付きの内容が来ても、同時に渡されるプレーンテキストだけを使う
        handlePaste(view, event) {
          const source = event.clipboardData?.getData("text/plain") ?? "";
          if (source === "") return false;
          view.dispatch(
            view.state.tr
              .replaceSelection(sourceSlice(source, view.state.schema))
              .setMeta("paste", true)
              .setMeta("uiEvent", "paste")
              .scrollIntoView(),
          );
          return true;
        },
        handleDrop(view, event, _slice, moved) {
          const source = event.dataTransfer?.getData("text/plain") ?? "";
          const target = view.posAtCoords({ left: event.clientX, top: event.clientY });
          if (moved || source === "" || target === null) return false;
          const { tr, schema } = view.state;
          tr.replace(target.pos, target.pos, sourceSlice(source, schema)).setMeta(
            "uiEvent",
            "drop",
          );
          // ProseMirror の既定のドロップと同じく、入れた文字を選択する
          tr.setSelection(
            TextSelection.between(
              tr.doc.resolve(target.pos),
              tr.doc.resolve(tr.mapping.map(target.pos)),
            ),
          );
          view.dispatch(tr);
          view.focus();
          return true;
        },
      },
    }),
  ],
});
