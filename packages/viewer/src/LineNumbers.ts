import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/**
 * 原稿の行番号を表示する TipTap の拡張
 *
 * 番号は CSS のカウンターで描くので、長い原稿でも入力のたびに番号を計算し直さない
 */
export const LineNumbers = Extension.create({
  name: "kgvLineNumbers",
  addProseMirrorPlugins: () => [
    new Plugin({
      props: {
        attributes: { class: "kgv-editor-lines" },
        decorations: ({ doc, selection }) => {
          const { $head } = selection;
          if ($head.depth === 0) return DecorationSet.empty;
          return DecorationSet.create(doc, [
            Decoration.node($head.before(1), $head.after(1), { class: "kgv-editor-active-line" }),
          ]);
        },
      },
    }),
  ],
});
