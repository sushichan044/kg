import { Extension } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";

import { trackComposition } from "./composition-tracker";
import type { CompositionTracker } from "./composition-tracker";
import { readCaret } from "./manuscript-document";
import type { SourcePosition } from "./manuscript-document";

export type ManuscriptUpdateOptions = Readonly<{
  /**
   * 編集後の原稿を受け取る
   * IME の変換中は呼ばず、確定してから呼ぶ
   */
  onSourceChange: (source: string) => void;
  /**
   * 書き手がカーソルを動かすか編集すると、カーソルのある原稿の位置を渡して呼ぶ
   * `NovelViewer` の `scrollToSource` に渡すと、プレビューがカーソルを追う
   */
  onCaretChange: ((caret: SourcePosition) => void) | null;
}>;

type ManuscriptUpdateStorage = { composition: CompositionTracker | null };

function report(editor: Editor, options: ManuscriptUpdateOptions, edited: boolean): void {
  const { doc, selection } = editor.state;
  const caret = readCaret(doc, selection.head);
  if (edited) options.onSourceChange(caret.source);
  // 外部の変更を取り込んだだけのときなど、書き手が触っていない間は知らせない
  if (editor.isFocused) options.onCaretChange?.(caret);
}

/**
 * 編集のたびに原稿の文字列を知らせる TipTap の拡張
 */
export const ManuscriptUpdate = Extension.create<ManuscriptUpdateOptions, ManuscriptUpdateStorage>({
  name: "kgvManuscriptUpdate",
  addOptions: () => ({ onSourceChange: () => {}, onCaretChange: null }),
  addStorage: () => ({ composition: null }),
  addProseMirrorPlugins() {
    const composition = trackComposition(() => {
      report(this.editor, this.options, true);
    });
    this.storage.composition = composition;
    return [
      new Plugin({
        props: { handleDOMEvents: composition.handleDOMEvents },
        view: () => ({ destroy: composition.dispose }),
      }),
    ];
  },
  onUpdate() {
    if (this.storage.composition?.isActive() !== true) report(this.editor, this.options, true);
  },
  onSelectionUpdate({ transaction }) {
    // 編集に伴う移動は onUpdate で知らせる
    if (this.options.onCaretChange === null || transaction.docChanged) return;
    if (this.storage.composition?.isActive() !== true) report(this.editor, this.options, false);
  },
});
