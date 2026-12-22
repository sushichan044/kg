import { Extension, Node } from "@tiptap/core";
import { history, redo, undo } from "@tiptap/pm/history";
import { Plugin } from "@tiptap/pm/state";

import { diagnosticsPlugin } from "./editor-diagnostics";
import { readSource, sourceSlice } from "./manuscript-document";

// 原稿は記法も含めてプレーンテキストなので、行を表す段落のほかは文書に持たせない
const ManuscriptDocument = Node.create({ name: "doc", topNode: true, content: "paragraph+" });

const ManuscriptText = Node.create({ name: "text", group: "inline" });

const ManuscriptLine = Node.create({
  name: "paragraph",
  group: "block",
  content: "text*",
  parseHTML: () => [{ tag: "p" }],
  renderHTML: () => ["p", 0],
});

const ManuscriptEditing = Extension.create({
  name: "kgvManuscriptEditing",
  addKeyboardShortcuts() {
    const splitLine = () => this.editor.commands.splitBlock();
    const undoEdit = () => undo(this.editor.state, this.editor.view.dispatch);
    const redoEdit = () => redo(this.editor.state, this.editor.view.dispatch);
    return {
      "Shift-Enter": splitLine,
      "Mod-Enter": splitLine,
      "Mod-z": undoEdit,
      "Shift-Mod-z": redoEdit,
      "Mod-y": redoEdit,
    };
  },
  addProseMirrorPlugins() {
    return [
      history(),
      diagnosticsPlugin(),
      new Plugin({
        props: {
          clipboardTextSerializer: (slice) => readSource(slice.content),
          // 書式付きの内容が来ても、同時に渡されるプレーンテキストだけを使う
          handlePaste(view, event) {
            const source = event.clipboardData?.getData("text/plain") ?? "";
            if (source !== "")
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
            if (moved) return false;
            const source = event.dataTransfer?.getData("text/plain") ?? "";
            const target = view.posAtCoords({ left: event.clientX, top: event.clientY });
            if (source !== "" && target !== null)
              view.dispatch(
                view.state.tr
                  .replace(target.pos, target.pos, sourceSlice(source, view.state.schema))
                  .setMeta("uiEvent", "drop"),
              );
            return true;
          },
        },
      }),
    ];
  },
});

export const manuscriptKit = [
  ManuscriptDocument,
  ManuscriptText,
  ManuscriptLine,
  ManuscriptEditing,
];
