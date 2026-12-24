import { DiagnosticPopover } from "@sushichan044/kg-viewer";
import type { ManuscriptResults, SourcePosition } from "@sushichan044/kg-viewer";
import {
  LineNumbers,
  ManuscriptDiagnostics,
  ManuscriptNotation,
  ManuscriptUpdate,
  ParagraphIndent,
  PlainText,
  toManuscriptContent,
} from "@sushichan044/kg-viewer/tiptap";
import type { HoveredDiagnostics } from "@sushichan044/kg-viewer/tiptap";
import type { Editor } from "@tiptap/core";
import { Document } from "@tiptap/extension-document";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Text } from "@tiptap/extension-text";
import { Dropcursor, UndoRedo } from "@tiptap/extensions";
import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useImperativeHandle, useState } from "react";
import type { Ref } from "react";

import type { Draft } from "../draft";
import type { ManuscriptNotation as Notation } from "../lib/storage";

export type ManuscriptEditorHandle = Readonly<{
  /**
   * 指摘された本文を選択し、見える位置まで動かす
   */
  selectDiagnostic: (id: string) => void;
}>;

/**
 * 変わった行だけを置き換える
 * 全体を置き換えると、外部の変更を取り込むたびにカーソルが動いてしまう
 */
function replaceSource(editor: Editor, source: string): void {
  const { doc, schema } = editor.state;
  const next = schema.nodeFromJSON(toManuscriptContent(source));
  const start = doc.content.findDiffStart(next.content);
  if (start === null) return;

  const from = doc.resolve(start).index(0);
  let end = 0;
  while (
    end < Math.min(doc.childCount, next.childCount) - from &&
    doc.child(doc.childCount - 1 - end).eq(next.child(next.childCount - 1 - end))
  )
    end += 1;

  const offsetOf = (node: typeof doc, index: number) => {
    let offset = 0;
    for (let child = 0; child < index; child += 1) offset += node.child(child).nodeSize;
    return offset;
  };
  editor.view.dispatch(
    editor.state.tr.replaceWith(
      offsetOf(doc, from),
      offsetOf(doc, doc.childCount - end),
      next.content.cut(offsetOf(next, from), offsetOf(next, next.childCount - end)),
    ),
  );
}

type ManuscriptEditorProps = Readonly<{
  /**
   * エディタを作るときに一度だけ読む ファイルを切り替えるときは key を変えて作り直す
   */
  draft: Draft;
  results: ManuscriptResults;
  notation: Notation;
  editable: boolean;
  /**
   * エディタを作るときに一度だけ読む
   */
  onCaretChange: (caret: SourcePosition) => void;
  ref?: Ref<ManuscriptEditorHandle>;
}>;

export function ManuscriptEditor({
  draft,
  results,
  notation,
  editable,
  onCaretChange,
  ref,
}: ManuscriptEditorProps) {
  const [hovered, setHovered] = useState<HoveredDiagnostics | null>(null);
  const [extensions] = useState(() => [
    Document,
    Paragraph,
    Text,
    UndoRedo,
    Dropcursor,
    PlainText,
    LineNumbers,
    ParagraphIndent,
    ManuscriptNotation.configure({ notation, dimMarkers: true }),
    ManuscriptUpdate.configure({ onSourceChange: draft.edit, onCaretChange }),
    ManuscriptDiagnostics.configure({ results, onHover: setHovered }),
  ]);
  const [content] = useState(() => toManuscriptContent(draft.source));
  const editor = useEditor({
    extensions,
    content,
    editable,
    // 新しい原稿は、開いたらそのまま書き始められるようにする
    autofocus: draft.source === "" ? "start" : false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "manuscript-editor",
        role: "textbox",
        "aria-label": "原稿本文",
        "aria-multiline": "true",
        spellcheck: "false",
      },
      handleKeyDown: (_view, event) => {
        if (event.key !== "s" || !(event.metaKey || event.ctrlKey) || event.altKey) return false;
        // 自動で保存されるが、癖で押したときにブラウザーの保存画面を出さない
        event.preventDefault();
        void draft.flush();
        return true;
      },
    },
  });

  useEffect(() => {
    editor.commands.setManuscriptNotation(notation);
  }, [editor, notation]);

  useEffect(() => {
    replaceSource(editor, draft.source);
    return draft.subscribeImports((source) => {
      replaceSource(editor, source);
    });
  }, [draft, editor]);

  useImperativeHandle(
    ref,
    () => ({
      selectDiagnostic: (id) => {
        editor.chain().focus().selectManuscriptDiagnostic(id).run();
      },
    }),
    [editor],
  );

  return (
    <div className="manuscript-editor-surface">
      <EditorContent editor={editor} />
      {hovered === null ? null : (
        <DiagnosticPopover
          {...hovered}
          onClose={() => {
            setHovered(null);
          }}
        />
      )}
    </div>
  );
}
