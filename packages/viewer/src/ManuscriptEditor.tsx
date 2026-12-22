import { Tooltip } from "@base-ui/react/tooltip";
import type { ManuscriptDiagnostic } from "@sushichan044/kg-core";
import type { Editor, Extensions } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { PointerEvent, Ref } from "react";

import { DiagnosticMessage } from "./DiagnosticMessage";
import {
  clearDiagnostics,
  diagnosticRange,
  diagnosticsAt,
  showDiagnostics,
} from "./editor-diagnostics";
import { documentContent, readSource } from "./manuscript-document";
import { manuscriptKit } from "./manuscript-kit";

export type ManuscriptEditorDiagnostics = Readonly<{
  /**
   * 指摘を作った原稿 編集中の原稿と違うあいだは、指摘を反映せずに待つ
   */
  source: string;
  items: readonly ManuscriptDiagnostic[];
}>;

export type ManuscriptEditorProps = Readonly<{
  /**
   * 最初に表示する原稿 あとから変えても反映しないので、別の原稿を開くときは `key` を変える
   */
  defaultSource: string;
  /**
   * 編集後の原稿を受け取る 改行は LF にそろう
   * IME の変換中は呼ばず、確定してから呼ぶ
   */
  onSourceChange?: (source: string) => void;
  onComposingChange?: (composing: boolean) => void;
  diagnostics?: ManuscriptEditorDiagnostics | null;
  /**
   * 追加する TipTap の拡張 最初の値だけを使う
   * 原稿はプレーンテキストなので、ノードやマークを足しても `onSourceChange` には現れない
   */
  extensions?: Extensions;
  autoFocus?: boolean;
  ariaLabel?: string;
  className?: string;
  ref?: Ref<ManuscriptEditorHandle>;
}>;

export type ManuscriptEditorHandle = Readonly<{
  /**
   * TipTap のエディタ 作られるまでは null
   */
  editor: Editor | null;
  focus: () => void;
  /**
   * 指摘の範囲を選択し、見える位置までスクロールする
   */
  selectDiagnostic: (id: string) => void;
}>;

type HoveredMark = Readonly<{
  anchor: Element;
  diagnostics: readonly ManuscriptDiagnostic[];
  // 指摘が差し替わると anchor が文書から外れることがあるので、どの指摘のときの印かを覚えておく
  items: readonly ManuscriptDiagnostic[] | undefined;
}>;

/**
 * 原稿を編集する TipTap のエディタ
 */
export function ManuscriptEditor({
  defaultSource,
  onSourceChange,
  onComposingChange,
  diagnostics,
  extensions,
  autoFocus = false,
  ariaLabel = "原稿本文",
  className,
  ref,
}: ManuscriptEditorProps) {
  const [initial] = useState(() => ({
    content: documentContent(defaultSource),
    extensions: [...manuscriptKit, ...(extensions ?? [])],
  }));
  const [composing, setComposing] = useState(false);
  const [hovered, setHovered] = useState<HoveredMark | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // ProseMirror の composing は確定した文字を反映する前に下りることがあるので、自分で覚える
  const withholding = useRef(false);
  const compositionEnd = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const editor = useEditor({
    ...initial,
    autofocus: autoFocus ? "start" : false,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "kgv-editor-content",
        role: "textbox",
        "aria-label": ariaLabel,
        "aria-multiline": "true",
        spellcheck: "false",
      },
    },
    onUpdate: ({ editor: updated }) => {
      setHovered(null);
      if (!withholding.current) onSourceChange?.(readSource(updated.state.doc.content));
    },
  });

  useEffect(
    () => () => {
      clearTimeout(compositionEnd.current);
    },
    [],
  );

  const source = diagnostics?.source;
  const items = diagnostics?.items;
  useEffect(() => {
    // 変換中に DOM を作り替えると、IME の変換が途切れる
    if (editor === null || composing) return;
    if (source === undefined || items === undefined) clearDiagnostics(editor.view);
    else showDiagnostics(editor.view, source, items);
  }, [editor, composing, source, items]);

  useImperativeHandle(
    ref,
    () => ({
      editor,
      focus: () => {
        editor?.commands.focus();
      },
      selectDiagnostic: (id) => {
        if (editor === null) return;
        const range = diagnosticRange(editor.state, id);
        if (range === undefined) return;
        editor
          .chain()
          .focus()
          .setTextSelection({ from: range.from, to: range.to })
          .scrollIntoView()
          .run();
      },
    }),
    [editor],
  );

  const hoverMark = ({ target }: PointerEvent) => {
    const anchor = target instanceof Element ? target.closest(".kgv-editor-diagnostic") : null;
    if (editor === null || anchor === null) {
      setHovered(null);
      return;
    }
    setHovered({
      anchor,
      diagnostics: diagnosticsAt(editor.state, editor.view.posAtDOM(anchor, 0)),
      items,
    });
  };

  const shown = hovered !== null && hovered.items === items ? hovered : null;

  return (
    <div ref={root} className={["kgv-editor", className].filter(Boolean).join(" ")}>
      <EditorContent
        className="kgv-editor-surface"
        editor={editor}
        onPointerOver={(event) => {
          if (event.pointerType !== "touch") hoverMark(event);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== "touch") setHovered(null);
        }}
        onPointerUp={(event) => {
          if (event.pointerType === "touch") hoverMark(event);
        }}
        onCompositionStart={() => {
          clearTimeout(compositionEnd.current);
          withholding.current = true;
          setComposing(true);
          onComposingChange?.(true);
        }}
        onCompositionEnd={() => {
          clearTimeout(compositionEnd.current);
          // ProseMirror が確定した文字を文書に反映するのを待つ
          compositionEnd.current = setTimeout(() => {
            withholding.current = false;
            if (editor !== null) onSourceChange?.(readSource(editor.state.doc.content));
            setComposing(false);
            onComposingChange?.(false);
          }, 0);
        }}
      />
      <Tooltip.Root
        open={shown !== null}
        onOpenChange={(open) => {
          if (!open) setHovered(null);
        }}
      >
        <Tooltip.Portal container={root}>
          <Tooltip.Positioner
            className="kgv-diagnostic-positioner"
            anchor={shown?.anchor ?? null}
            positionMethod="fixed"
            side="bottom"
            align="start"
            sideOffset={6}
            collisionPadding={8}
          >
            <Tooltip.Popup className="kgv-diagnostic-popover" role="tooltip" aria-label="診断">
              {shown?.diagnostics.map((diagnostic) => (
                <DiagnosticMessage key={diagnostic.id} diagnostic={diagnostic} />
              ))}
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    </div>
  );
}
