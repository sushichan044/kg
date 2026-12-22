import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";

import { trackComposition } from "./composition-tracker";
import type { CompositionTracker } from "./composition-tracker";
import { getManuscriptSource } from "./manuscript-document";

export type ManuscriptUpdateOptions = Readonly<{
  /**
   * 編集後の原稿を受け取る
   * IME の変換中は呼ばず、確定してから呼ぶ
   */
  onSourceChange: (source: string) => void;
}>;

type ManuscriptUpdateStorage = { composition: CompositionTracker | null };

/**
 * 編集のたびに原稿の文字列を知らせる TipTap の拡張
 */
export const ManuscriptUpdate = Extension.create<ManuscriptUpdateOptions, ManuscriptUpdateStorage>({
  name: "kgvManuscriptUpdate",
  addOptions: () => ({ onSourceChange: () => {} }),
  addStorage: () => ({ composition: null }),
  addProseMirrorPlugins() {
    const composition = trackComposition(() => {
      this.options.onSourceChange(getManuscriptSource(this.editor));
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
    if (this.storage.composition?.isActive() !== true)
      this.options.onSourceChange(getManuscriptSource(this.editor));
  },
});
