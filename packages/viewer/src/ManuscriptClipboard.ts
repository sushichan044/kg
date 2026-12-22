import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";

import { readManuscript, sourceSlice } from "./manuscript-document";

/**
 * コピー、貼り付け、ドロップを原稿の文字列で行う TipTap の拡張
 *
 * TipTap の既定では、コピーすると改行が 2 倍になり、貼り付けると空行が消える
 */
export const ManuscriptClipboard = Extension.create({
  name: "kgvManuscriptClipboard",
  addProseMirrorPlugins: () => [
    new Plugin({
      props: {
        clipboardTextSerializer: ({ content }, { state }) =>
          readManuscript(state.schema.topNodeType.create(null, content)).source,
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
          view.dispatch(
            view.state.tr
              .replace(target.pos, target.pos, sourceSlice(source, view.state.schema))
              .setMeta("uiEvent", "drop"),
          );
          return true;
        },
      },
    }),
  ],
});
