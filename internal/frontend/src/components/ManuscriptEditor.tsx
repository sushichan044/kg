import { DiagnosticPopover } from "@sushichan044/kg-viewer";
import type { ManuscriptResults, SourcePosition } from "@sushichan044/kg-viewer";
import { ManuscriptKit, toManuscriptContent } from "@sushichan044/kg-viewer/tiptap";
import type { HoveredDiagnostics } from "@sushichan044/kg-viewer/tiptap";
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
  /**
   * 指摘された本文を直す
   */
  fixDiagnostic: (id: string) => void;
  /**
   * 自動で直せる指摘をまとめて直す
   */
  fixAllDiagnostics: () => void;
}>;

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
    ManuscriptKit.configure({
      manuscriptNotation: { notation, dimMarkers: true },
      manuscriptUpdate: { onSourceChange: draft.edit, onCaretChange },
      manuscriptDiagnostics: { results, onHover: setHovered },
    }),
  ]);
  const [content] = useState(() => toManuscriptContent(draft.source));
  const editor = useEditor({
    extensions,
    content,
    editable,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "manuscript-editor",
        role: "textbox",
        "aria-label": "原稿本文",
        "aria-multiline": "true",
        spellcheck: "false",
      },
    },
  });

  // 新しい原稿は、開いたらそのまま書き始められるようにする
  // Tiptap の autofocus は、描画が遅いと本文が画面に入る前に働いて効かないので、画面に入ってから移す
  const [startsEmpty] = useState(() => draft.source === "");
  useEffect(() => {
    if (startsEmpty) editor.commands.focus("start");
  }, [editor, startsEmpty]);

  useEffect(() => {
    editor.commands.setManuscriptNotation(notation);
  }, [editor, notation]);

  useEffect(() => {
    editor.commands.setManuscriptSource(draft.source);
    return draft.subscribeImports((source) => {
      editor.commands.setManuscriptSource(source);
    });
  }, [draft, editor]);

  useImperativeHandle(
    ref,
    () => ({
      selectDiagnostic: (id) => {
        editor.chain().focus().selectManuscriptDiagnostic(id).run();
      },
      fixDiagnostic: (id) => {
        editor.chain().focus().fixManuscriptDiagnostic(id).run();
      },
      fixAllDiagnostics: () => {
        editor.chain().focus().fixAllManuscriptDiagnostics().run();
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
          {...(editable
            ? {
                onFix: ({ id }) => {
                  editor.chain().focus().fixManuscriptDiagnostic(id).run();
                },
              }
            : {})}
        />
      )}
    </div>
  );
}
