import { kakuyomuParser, parseManuscript, pixivParser } from "@sushichan044/kg-core";
import { Extension } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import type { Selection, Transaction } from "@tiptap/pm/state";

import type { ManuscriptNotation as Notation } from "./manuscript-pipeline";
import { notationMarkersPlugin, refreshNotationMarkers } from "./notation-markers";
import { hanRunAt, notationAt, skipMarker } from "./notation-spans";

export type ManuscriptNotationOptions = Readonly<{
  notation: Notation;
  /**
   * コマンドを呼ぶキー null にすると割り当てない
   */
  shortcuts: Readonly<{ ruby: string | null; emphasis: string | null }>;
  /**
   * 記法の記号を本文より薄く表示する 既定は false
   */
  dimMarkers: boolean;
}>;

type ManuscriptNotationStorage = { notation: Notation };

declare module "@tiptap/core" {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- TipTap のコマンドは宣言のマージで足す
  interface Commands<ReturnType> {
    kgvManuscriptNotation: {
      /**
       * 使う記法を切り替える
       */
      setManuscriptNotation: (notation: Notation) => ReturnType;
      /**
       * 選択した文字にルビを振る 選択が無ければ、カーソルに接する漢字に振る
       * reading を省くと、読みを入力する位置にカーソルを置く
       * 既にルビがあれば、その読みを選択する
       */
      setManuscriptRuby: (ruby?: Readonly<{ reading?: string }>) => ReturnType;
      /**
       * 選択した文字に傍点を付ける 既に付いていれば外す
       * 選択が無ければ、空の記法を入れて中にカーソルを置く
       */
      toggleManuscriptEmphasis: () => ReturnType;
    };
  }
}

const RUBY = {
  kakuyomu: { opening: "｜", separator: "《", closing: "》" },
  pixiv: { opening: "[[rb:", separator: " > ", closing: "]]" },
} as const;

const EMPHASIS = {
  kakuyomu: { opening: "《《", closing: "》》" },
  pixiv: { opening: "[[emphasismark:", closing: " > ・]]" },
} as const;

/**
 * 記法を付けた文字列が、対象の文字全体への注釈 1 つとして読めるかどうか
 */
function isAnnotated(
  source: string,
  text: string,
  notation: Notation,
  kind: "ruby" | "emphasis",
): boolean {
  const parser = { kakuyomu: kakuyomuParser, pixiv: pixivParser }[notation];
  const parsed = parseManuscript(source, { parser });
  if (!parsed.ok) return false;
  const { annotations, displayText } = parsed.value;
  return displayText === text && annotations.length === 1 && annotations[0]?.kind === kind;
}

type SelectedLine = Readonly<{ text: string; origin: number; from: number; to: number }>;

/**
 * 選択範囲のある行と、行の中での選択範囲
 * 選択が複数の行にわたるか、行の文字と文書の位置が 1 対 1 に対応しなければ null を返す
 */
function selectedLine({ $from, $to }: Selection): SelectedLine | null {
  const { parent } = $from;
  if (!parent.isTextblock || !$from.sameParent($to)) return null;
  const text = parent.textBetween(0, parent.content.size, "", "\uFFFC");
  if (text.length !== parent.content.size) return null;
  return { text, origin: $from.start(), from: $from.parentOffset, to: $to.parentOffset };
}

function select(tr: Transaction, from: number, to = from): void {
  tr.setSelection(TextSelection.create(tr.doc, from, to)).scrollIntoView();
}

/**
 * ルビと傍点の記法の入力を助ける TipTap の拡張
 */
export const ManuscriptNotation = Extension.create<
  ManuscriptNotationOptions,
  ManuscriptNotationStorage
>({
  name: "kgvManuscriptNotation",
  // 改行のキーを ParagraphIndent や StarterKit より先に受け取る
  priority: 200,
  addOptions: () => ({
    notation: "kakuyomu",
    shortcuts: { ruby: "Mod-Alt-r", emphasis: "Mod-Alt-b" },
    dimMarkers: false,
  }),
  addStorage() {
    return { notation: this.options.notation };
  },

  addCommands() {
    return {
      setManuscriptNotation:
        (notation) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            this.storage.notation = notation;
            refreshNotationMarkers(tr);
          }
          return true;
        },

      setManuscriptRuby:
        (ruby) =>
        ({ tr, dispatch }) => {
          const reading = ruby?.reading;
          const { notation } = this.storage;
          const line = selectedLine(tr.selection);
          if (line === null) return false;

          const current = notationAt(line.text, notation, line.from, line.to);
          if (current !== null) {
            const slot = current.span.slots[1];
            if (slot === undefined) return false;
            if (!dispatch) return true;
            if (reading !== undefined)
              tr.insertText(reading, line.origin + slot.start, line.origin + slot.end);
            const end = reading === undefined ? slot.end : slot.start + reading.length;
            select(tr, line.origin + slot.start, line.origin + end);
            return true;
          }

          const target =
            line.from < line.to
              ? { start: line.from, end: line.to }
              : (hanRunAt(line.text, line.from) ?? { start: line.from, end: line.from });
          const text = line.text.slice(target.start, target.end);
          const { opening, separator, closing } = RUBY[notation];
          const before = `${opening}${text}${separator}`;
          // 読みがまだ無いときは、仮の読みで親文字だけを確かめる
          const complete = `${before}${reading ?? "あ"}${closing}`;
          if (text !== "" && !isAnnotated(complete, text, notation, "ruby")) return false;
          if (!dispatch) return true;

          const start = line.origin + target.start;
          const source = `${before}${reading ?? ""}${closing}`;
          tr.insertText(source, start, line.origin + target.end);
          if (text === "") select(tr, start + opening.length);
          else select(tr, start + (reading === undefined ? before.length : source.length));
          return true;
        },

      toggleManuscriptEmphasis:
        () =>
        ({ tr, dispatch }) => {
          const { notation } = this.storage;
          const line = selectedLine(tr.selection);
          if (line === null) return false;

          const current = notationAt(line.text, notation, line.from, line.to);
          if (current !== null) {
            const { span } = current;
            const [slot] = span.slots;
            if (span.kind !== "emphasis" || slot === undefined) return false;
            if (!dispatch) return true;
            tr.delete(line.origin + slot.end, line.origin + span.end);
            tr.delete(line.origin + span.start, line.origin + slot.start);
            return true;
          }

          const text = line.text.slice(line.from, line.to);
          const { opening, closing } = EMPHASIS[notation];
          const source = `${opening}${text}${closing}`;
          if (text !== "" && !isAnnotated(source, text, notation, "emphasis")) return false;
          if (!dispatch) return true;

          const start = line.origin + line.from;
          tr.insertText(source, start, line.origin + line.to);
          // 書式の切り替えと同じく選択を保ち、もう一度押すと外れるようにする
          select(tr, start + opening.length, start + opening.length + text.length);
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    if (!this.options.dimMarkers) return [];
    return [
      notationMarkersPlugin(
        () => this.editor.view,
        () => this.storage.notation,
      ),
    ];
  },

  addKeyboardShortcuts() {
    const { ruby, emphasis } = this.options.shortcuts;

    const inNotation = (editor: Editor) => {
      const line = selectedLine(editor.state.selection);
      if (line === null) return null;
      const found = notationAt(line.text, this.storage.notation, line.from, line.to);
      return found === null || found.slot === -1 ? null : { ...found, line };
    };
    const move = (editor: Editor, from: number, to = from) => {
      const { tr } = editor.state;
      select(tr, from, to);
      editor.view.dispatch(tr);
      return true;
    };
    const moveToSlot = (editor: Editor, step: 1 | -1) => {
      const found = inNotation(editor);
      if (found === null) return false;
      const { span, slot, line } = found;
      const next = span.slots[slot + step];
      if (next !== undefined) return move(editor, line.origin + next.start, line.origin + next.end);
      return step === 1 ? move(editor, line.origin + span.end) : false;
    };
    const skip = (editor: Editor, direction: "forward" | "backward") => {
      const { state, view } = editor;
      // 縦書きのエディタでは、左右の矢印キーは行の移動になる
      if (!state.selection.empty || getComputedStyle(view.dom).writingMode !== "horizontal-tb")
        return false;
      const line = selectedLine(state.selection);
      if (line === null) return false;
      const target = skipMarker(line.text, this.storage.notation, line.from, direction);
      return target === null ? false : move(editor, line.origin + target);
    };

    return {
      ...(ruby === null ? {} : { [ruby]: () => this.editor.commands.setManuscriptRuby() }),
      ...(emphasis === null
        ? {}
        : { [emphasis]: () => this.editor.commands.toggleManuscriptEmphasis() }),
      Tab: ({ editor }) => moveToSlot(editor, 1),
      "Shift-Tab": ({ editor }) => moveToSlot(editor, -1),
      // 記法は行をまたげないので、入力し終えた位置での改行は記法の外へ出る操作にする
      Enter: ({ editor }) => {
        const found = inNotation(editor);
        if (found === null) return false;
        const { span, slot, line } = found;
        if (slot !== span.slots.length - 1 || line.to !== span.slots[slot]?.end) return false;
        return move(editor, line.origin + span.end);
      },
      ArrowRight: ({ editor }) => skip(editor, "forward"),
      ArrowLeft: ({ editor }) => skip(editor, "backward"),
      // 空の読みや傍点を消すと、記法をやめて元の文字に戻す
      Backspace: ({ editor }) => {
        const found = inNotation(editor);
        if (found === null || !editor.state.selection.empty) return false;
        const { span, slot, line } = found;
        const last = span.slots.at(-1);
        if (slot !== span.slots.length - 1 || last === undefined || last.start !== last.end)
          return false;
        const [base] = span.slots;
        const text = base === undefined ? "" : line.text.slice(base.start, base.end);
        const { tr } = editor.state;
        tr.insertText(text, line.origin + span.start, line.origin + span.end);
        select(tr, line.origin + span.start + text.length);
        editor.view.dispatch(tr);
        return true;
      },
    };
  },
});
