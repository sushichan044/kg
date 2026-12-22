import { Editor } from "@tiptap/core";
import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { expect, test as base } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  getManuscriptSource,
  LineNumbers,
  ManuscriptNotation,
  ParagraphIndent,
  PlainText,
  toManuscriptContent,
} from "./tiptap";

import "./styles.css";

type CreateEditor = (source: string, extensions: Extensions) => Editor;

const test = base.extend<{ createEditor: CreateEditor }>({
  createEditor: async ({}, use) => {
    const cleanups: Array<() => void> = [];
    await use((source, extensions) => {
      const element = document.createElement("div");
      document.body.append(element);
      const editor = new Editor({
        element,
        extensions: [StarterKit, PlainText, ...extensions],
        content: toManuscriptContent(source),
      });
      editor.view.focus();
      cleanups.push(() => {
        editor.destroy();
        element.remove();
      });
      return editor;
    });
    for (const cleanup of cleanups) cleanup();
  },
});

function select(editor: Editor, text: string): void {
  const start = editor.state.doc.textContent.indexOf(text) + 1;
  editor.commands.setTextSelection({ from: start, to: start + text.length });
}

test("numbers every line and follows the caret", async ({ createEditor }) => {
  const editor = createEditor("一\n\n三", [LineNumbers]);
  editor.commands.focus("end");

  await userEvent.keyboard("{Shift>}{Enter}{/Shift}d");

  const lines = editor.view.dom.querySelectorAll(".kgv-editor-lines > *");
  await expect.poll(() => getManuscriptSource(editor)).toBe("一\n\n三\nd");
  expect(editor.view.dom.children).toHaveLength(4);
  expect(lines).toHaveLength(4);
  const last = lines[3];
  expect.assert(last !== undefined);
  expect(getComputedStyle(last, "::before").content).toContain("counter(");
  expect(last.classList.contains("kgv-editor-active-line")).toBe(true);
  expect(editor.view.dom.querySelectorAll(".kgv-editor-active-line")).toHaveLength(1);
});

test("indents the next paragraph and leaves blank lines empty", async ({ createEditor }) => {
  const editor = createEditor("　a", [ParagraphIndent]);
  editor.commands.focus("end");

  await userEvent.keyboard("{Enter}b{Enter}{Enter}c");

  await expect.poll(() => getManuscriptSource(editor)).toBe("　a\n　b\n\n　c");
});

test("removes the automatic indent before a bracket, but not a typed one", async ({
  createEditor,
}) => {
  const editor = createEditor("　a", [ParagraphIndent]);
  editor.commands.focus("end");
  await userEvent.keyboard("{Enter}");

  document.execCommand("insertText", false, "「");
  await expect.poll(() => getManuscriptSource(editor)).toBe("　a\n「");
  editor.commands.insertContentAt(editor.state.doc.content.size - 1, "b");
  editor.commands.insertContentAt(5, "　");

  expect(getManuscriptSource(editor)).toBe("　a\n　「b");
});

test("waits for the IME composition before removing the indent", async ({ createEditor }) => {
  const editor = createEditor("　a", [ParagraphIndent]);
  editor.commands.focus("end");
  await userEvent.keyboard("{Enter}");

  editor.view.dom.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
  document.execCommand("insertText", false, "「あ");
  await expect.poll(() => getManuscriptSource(editor)).toContain("あ");
  const composing = getManuscriptSource(editor);
  editor.view.dom.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));

  expect(composing).toBe("　a\n　「あ");
  await expect.poll(() => getManuscriptSource(editor)).toBe("　a\n「あ");
});

test("does not indent a paragraph that is pushed down or starts with a bracket", ({
  createEditor,
}) => {
  const pushed = createEditor("見出し", [ParagraphIndent]);
  const split = createEditor("　一「二」", [ParagraphIndent]);

  pushed.commands.setTextSelection(1);
  pushed.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  split.commands.setTextSelection(3);
  split.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

  expect(getManuscriptSource(pushed)).toBe("\n見出し");
  expect(getManuscriptSource(split)).toBe("　一\n「二」");
});

function press(editor: Editor, key: string, init: KeyboardEventInit = {}): void {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }),
  );
}

function type(editor: Editor, text: string): void {
  editor.view.dispatch(editor.state.tr.insertText(text));
}

test.for([
  { notation: "kakuyomu", ruby: "あの｜山脈《さんみゃく》", emphasis: "あの《《山脈》》" },
  {
    notation: "pixiv",
    ruby: "あの[[rb:山脈 > さんみゃく]]",
    emphasis: "あの[[emphasismark:山脈 > ・]]",
  },
] as const)(
  "adds ruby and emphasis in $notation notation",
  ({ notation, ruby, emphasis }, { createEditor }) => {
    const editor = createEditor("あの山脈", [ManuscriptNotation]);
    editor.commands.setManuscriptNotation(notation);
    select(editor, "山脈");

    editor.commands.setManuscriptRuby({ reading: "さんみゃく" });
    const withRuby = getManuscriptSource(editor);
    editor.commands.undo();
    select(editor, "山脈");
    editor.commands.toggleManuscriptEmphasis();

    expect(withRuby).toBe(ruby);
    expect(getManuscriptSource(editor)).toBe(emphasis);
  },
);

test.for([
  { notation: "kakuyomu", expected: "あの｜山脈《やま》で" },
  { notation: "pixiv", expected: "あの[[rb:山脈 > やま]]で" },
] as const)(
  "puts ruby on the kanji before the caret with the keyboard in $notation notation",
  ({ notation, expected }, { createEditor }) => {
    const editor = createEditor("あの山脈", [ParagraphIndent, ManuscriptNotation]);
    editor.commands.setManuscriptNotation(notation);
    editor.commands.focus("end");
    // ProseMirror の Mod の決め方に合わせる Linux の WebKit は userAgent だけ Mac を名乗る
    const mod = navigator.platform.includes("Mac") ? { metaKey: true } : { ctrlKey: true };

    press(editor, "r", { ...mod, altKey: true });
    type(editor, "やま");
    press(editor, "Enter");
    type(editor, "で");

    expect(getManuscriptSource(editor)).toBe(expected);
  },
);

test("moves between the base, the reading, and the text after with Tab", ({ createEditor }) => {
  const editor = createEditor("", [ManuscriptNotation]);

  editor.commands.setManuscriptRuby();
  type(editor, "Go");
  press(editor, "Tab");
  type(editor, "ゴー");
  press(editor, "Tab", { shiftKey: true });
  type(editor, "Rust");
  press(editor, "Tab");
  type(editor, "ラスト");
  press(editor, "Tab");
  type(editor, "を書く");

  expect(getManuscriptSource(editor)).toBe("｜Rust《ラスト》を書く");
});

test("selects the reading of existing ruby", ({ createEditor }) => {
  const editor = createEditor("｜山脈《やま》", [ManuscriptNotation]);
  editor.commands.setTextSelection(3);

  editor.commands.setManuscriptRuby();
  type(editor, "さんみゃく");

  expect(getManuscriptSource(editor)).toBe("｜山脈《さんみゃく》");
});

test("toggles emphasis on and off", ({ createEditor }) => {
  const editor = createEditor("この山脈だ", [ManuscriptNotation]);
  select(editor, "山脈");

  editor.commands.toggleManuscriptEmphasis();
  const added = getManuscriptSource(editor);
  editor.commands.toggleManuscriptEmphasis();

  const { from, to } = editor.state.selection;
  expect(added).toBe("この《《山脈》》だ");
  expect(getManuscriptSource(editor)).toBe("この山脈だ");
  expect(editor.state.doc.textBetween(from, to)).toBe("山脈");
});

test("cancels the notation with Backspace while the reading is empty", ({ createEditor }) => {
  const editor = createEditor("山脈", [ManuscriptNotation]);
  editor.commands.focus("end");
  editor.commands.setManuscriptRuby();

  press(editor, "Backspace");
  type(editor, "へ");

  expect(getManuscriptSource(editor)).toBe("山脈へ");
});

test("steps over the markers with the arrow keys", ({ createEditor }) => {
  const editor = createEditor("《《山》》。", [ManuscriptNotation]);
  editor.commands.setTextSelection(1);

  press(editor, "ArrowRight");
  const inside = editor.state.selection.from;
  editor.commands.setTextSelection(6);
  press(editor, "ArrowLeft");

  expect(inside).toBe(3);
  expect(editor.state.selection.from).toBe(4);
});

test("breaks the line as usual outside a finished reading", ({ createEditor }) => {
  const editor = createEditor("《《山と海》》", [ManuscriptNotation]);
  editor.commands.setTextSelection(5);

  press(editor, "Enter");

  expect(getManuscriptSource(editor)).toBe("《《山と\n海》》");
});

test("refuses text that cannot take the notation", ({ createEditor }) => {
  const editor = createEditor("山《やま》\n脈", [ManuscriptNotation]);
  const refused: boolean[] = [];

  editor.commands.setTextSelection({ from: 1, to: 6 });
  refused.push(editor.commands.setManuscriptRuby());
  editor.commands.setTextSelection({ from: 1, to: 8 });
  refused.push(editor.commands.toggleManuscriptEmphasis());

  expect(refused).toEqual([false, false]);
  expect(getManuscriptSource(editor)).toBe("山《やま》\n脈");
});

function markers(editor: Editor): Array<string | null> {
  return [...editor.view.dom.querySelectorAll(".kgv-editor-notation")].map(
    ({ textContent }) => textContent,
  );
}

const DimmedNotation = ManuscriptNotation.configure({ dimMarkers: true });

test("dims the markers and follows edits and the notation", ({ createEditor }) => {
  const editor = createEditor("｜山《やま》\n[[rb:海 > うみ]]", [DimmedNotation]);
  const kakuyomu = markers(editor);

  editor.commands.deleteRange({ from: 1, to: 2 });
  editor.commands.insertContentAt(1, "《《あ》》");
  const edited = markers(editor);
  editor.commands.setManuscriptNotation("pixiv");

  expect(kakuyomu).toEqual(["｜", "《", "》"]);
  expect(edited).toEqual(["《《", "》》", "《", "》"]);
  expect(markers(editor)).toEqual(["[[rb:", " > ", "]]"]);
});

test("leaves the markers alone by default", ({ createEditor }) => {
  const editor = createEditor("｜山《やま》", [ManuscriptNotation]);

  editor.commands.setManuscriptNotation("kakuyomu");

  expect(markers(editor)).toEqual([]);
});

test("dims new markers after the IME composition", async ({ createEditor }) => {
  const editor = createEditor("", [DimmedNotation]);

  editor.view.dom.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
  document.execCommand("insertText", false, "山《やま》");
  await expect.poll(() => getManuscriptSource(editor)).toBe("山《やま》");
  const composing = markers(editor);
  editor.view.dom.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));

  expect(composing).toEqual([]);
  await expect.poll(() => markers(editor)).toEqual(["《", "》"]);
});
