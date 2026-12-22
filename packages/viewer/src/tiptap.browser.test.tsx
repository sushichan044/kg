import { NovelCompositionSettings, parseManuscript } from "@sushichan044/kg-core";
import { createDefaultProofreadingRules, proofreadManuscript } from "@sushichan044/kg-core/lint";
import { Editor } from "@tiptap/core";
import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";
import type { CSSProperties } from "react";
import { expect, test as base, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render, renderHook } from "vitest-browser-react";

import { DiagnosticPopover } from "./DiagnosticPopover";
import type { SourcePosition } from "./manuscript-document";
import {
  getManuscriptSource,
  ManuscriptDiagnostics,
  ManuscriptUpdate,
  PlainText,
  toManuscriptContent,
} from "./tiptap";
import type { HoveredDiagnostics } from "./tiptap";
import { useManuscript } from "./use-manuscript";

import "./styles.css";

type CreateEditor = (source: string, extensions: Extensions) => Editor;

// 利用者のエディタの代わりに、StarterKit だけのエディタへ拡張を足す
const test = base.extend<{ createEditor: CreateEditor }>({
  createEditor: async ({}, use) => {
    const cleanups: Array<() => void> = [];
    await use((source, extensions) => {
      const element = document.createElement("div");
      document.body.append(element);
      const editor = new Editor({
        element,
        extensions: [StarterKit, ...extensions],
        content: toManuscriptContent(source),
      });
      cleanups.push(() => {
        editor.destroy();
        element.remove();
      });
      return editor;
    });
    for (const cleanup of cleanups) cleanup();
  },
});

function proofread(source: string) {
  const parsed = parseManuscript(source);
  expect.assert(parsed.ok);
  const report = proofreadManuscript(parsed.value, { rules: createDefaultProofreadingRules() });
  expect.assert(report.ok);
  return { source, diagnostics: report.value };
}

function diagnosticFor(result: ReturnType<typeof proofread>, text: string) {
  const start = result.source.indexOf(text);
  const found = result.diagnostics.find(({ range }) => range.source.start === start);
  expect.assert(found !== undefined);
  return found;
}

function markedTexts(editor: Editor): Array<string | null> {
  return [...editor.view.dom.querySelectorAll(".kgv-editor-diagnostic")].map(
    (mark) => mark.textContent,
  );
}

function clipboardEvent(
  type: "copy" | "cut" | "paste",
  data: Readonly<Record<string, string>> = {},
) {
  const clipboardData = new DataTransfer();
  for (const [format, value] of Object.entries(data)) clipboardData.setData(format, value);
  return new ClipboardEvent(type, { bubbles: true, cancelable: true, clipboardData });
}

function compose(editor: Editor, text: string): void {
  editor.view.dom.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
  document.execCommand("insertText", false, text);
}

function commit(editor: Editor, text: string): void {
  editor.view.dom.dispatchEvent(
    new CompositionEvent("compositionend", { bubbles: true, data: text }),
  );
}

test("reports the edited source", async ({ createEditor }) => {
  const onSourceChange = vi.fn<(source: string) => void>();
  const editor = createEditor("", [ManuscriptUpdate.configure({ onSourceChange })]);
  editor.view.focus();

  await userEvent.keyboard("a{Enter}{Enter}b{Shift>}{Enter}{/Shift}c");

  await expect.poll(() => onSourceChange.mock.lastCall?.[0]).toBe("a\n\nb\nc");
});

test("withholds the source until the IME composition is committed", async ({ createEditor }) => {
  const onSourceChange = vi.fn<(source: string) => void>();
  const editor = createEditor("", [ManuscriptUpdate.configure({ onSourceChange })]);
  editor.view.focus();

  compose(editor, "かな");
  await expect.poll(() => editor.getText()).toBe("かな");
  const callsWhileComposing = onSourceChange.mock.calls.length;
  commit(editor, "かな");

  expect(callsWhileComposing).toBe(0);
  await expect.poll(() => onSourceChange.mock.lastCall?.[0]).toBe("かな");
});

test("reports the caret when the writer moves it or edits", async ({ createEditor }) => {
  const onCaretChange = vi.fn<(caret: SourcePosition) => void>();
  const editor = createEditor("前半\n\n後半", [ManuscriptUpdate.configure({ onCaretChange })]);
  editor.commands.setTextSelection(1);
  expect(onCaretChange).not.toHaveBeenCalled();
  editor.view.focus();

  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  const moved = onCaretChange.mock.lastCall?.[0];
  await userEvent.keyboard("。");

  expect(moved).toEqual({ source: "前半\n\n後半", offset: 6 });
  await expect
    .poll(() => onCaretChange.mock.lastCall?.[0])
    .toEqual({ source: "前半\n\n後半。", offset: 7 });
});

test("pastes only the plain text and keeps blank lines", ({ createEditor }) => {
  const onSourceChange = vi.fn<(source: string) => void>();
  const editor = createEditor("", [PlainText, ManuscriptUpdate.configure({ onSourceChange })]);

  editor.view.dom.dispatchEvent(
    clipboardEvent("paste", {
      "text/plain": "　前半\r\n\r\n　後半\r\n",
      "text/html": "<b>書式付きの別テキスト</b>",
    }),
  );

  expect(onSourceChange).toHaveBeenLastCalledWith("　前半\n\n　後半\n");
});

test("copies the selected lines as plain text only", ({ createEditor }) => {
  const source = "\n　前半\n\n　後半\n\n";
  const editor = createEditor(source, [PlainText]);
  editor.view.focus();
  editor.commands.selectAll();
  const copy = clipboardEvent("copy");

  editor.view.dom.dispatchEvent(copy);

  expect(copy.clipboardData?.types).toEqual(["text/plain"]);
  expect(copy.clipboardData?.getData("text/plain")).toBe(source);
});

test("inserts dropped text and selects it", ({ createEditor }) => {
  const editor = createEditor("前半", [PlainText]);
  const end = editor.view.coordsAtPos(3);
  const dataTransfer = new DataTransfer();
  dataTransfer.setData("text/plain", "後\n\n半");

  editor.view.dom.dispatchEvent(
    new DragEvent("drop", {
      bubbles: true,
      cancelable: true,
      clientX: end.left,
      clientY: (end.top + end.bottom) / 2,
      dataTransfer,
    }),
  );
  editor.commands.insertContent("続き");

  expect(getManuscriptSource(editor)).toBe("前半続き");
  expect(editor.isFocused).toBe(true);
});

test("cuts the selected lines", ({ createEditor }) => {
  const editor = createEditor("前半\n\n後半", [PlainText]);
  editor.view.focus();
  editor.commands.selectAll();
  const cut = clipboardEvent("cut");

  editor.view.dom.dispatchEvent(cut);

  expect(cut.clipboardData?.getData("text/plain")).toBe("前半\n\n後半");
  expect(getManuscriptSource(editor)).toBe("");
});

test("keeps typed symbols instead of turning them into formatting", async ({ createEditor }) => {
  const editor = createEditor("", [PlainText]);
  editor.view.focus();

  await userEvent.keyboard("- a{Enter}# b{Enter}**c** d");

  await expect.poll(() => getManuscriptSource(editor)).toBe("- a\n# b\n**c** d");
});

test("marks diagnostics and selects one by id", async ({ createEditor }) => {
  const result = proofread("　😀です。\n\n修正する。");
  const target = diagnosticFor(result, "修");
  const editor = createEditor(result.source, [ManuscriptDiagnostics]);

  editor.commands.setManuscriptDiagnostics(result);
  editor.chain().focus().selectManuscriptDiagnostic(target.id).run();

  await expect
    .element(page.getByText("修", { exact: true }))
    .toHaveAttribute("data-diagnostic-severity", target.severity);
  await expect.poll(() => window.getSelection()?.toString()).toBe("修");
});

test("keeps marks on their text while editing and ignores outdated diagnostics", ({
  createEditor,
}) => {
  const result = proofread("　前の行。\n修正する。");
  const only = { ...result, diagnostics: [diagnosticFor(result, "修")] };
  const editor = createEditor(only.source, [ManuscriptDiagnostics]);
  editor.commands.setManuscriptDiagnostics(only);

  editor.commands.insertContentAt(1, "追記");
  const applied = editor.commands.setManuscriptDiagnostics({ ...only, diagnostics: [] });

  expect(applied).toBe(false);
  expect(markedTexts(editor)).toEqual(["修"]);
});

test("clears the marks", ({ createEditor }) => {
  const result = proofread("修正する。");
  const editor = createEditor(result.source, [ManuscriptDiagnostics]);
  editor.commands.setManuscriptDiagnostics(result);
  const before = markedTexts(editor);

  editor.commands.clearManuscriptDiagnostics();

  expect(before).toEqual(["修"]);
  expect(markedTexts(editor)).toEqual([]);
});

test("waits for the IME composition before marking", async ({ createEditor }) => {
  const result = proofread("修正する。");
  const editor = createEditor("", [ManuscriptDiagnostics]);
  editor.view.focus();

  compose(editor, result.source);
  await expect.poll(() => editor.getText()).toBe(result.source);
  editor.commands.setManuscriptDiagnostics(result);
  editor.commands.setManuscriptDiagnostics(proofread("古い原稿。"));
  const marksWhileComposing = markedTexts(editor);
  commit(editor, result.source);

  expect(marksWhileComposing).toEqual([]);
  await expect.poll(() => markedTexts(editor)).toEqual(["修"]);
});

test("follows the CSS variables of the app in the marks and the popover", async ({
  createEditor,
}) => {
  const result = proofread("修正する。");
  const target = diagnosticFor(result, "修");
  const editor = createEditor(result.source, [ManuscriptDiagnostics]);
  editor.commands.setManuscriptDiagnostics(result);
  const mark = editor.view.dom.querySelector(".kgv-editor-diagnostic");
  expect.assert(mark !== null);

  const screen = await render(
    <div style={{ "--kgv-panel": "rgb(1, 2, 3)" } as CSSProperties}>
      <style>{`[data-diagnostic-severity="${target.severity}"] { --kgv-diagnostic: rgb(4, 5, 6); }`}</style>
      <DiagnosticPopover anchor={mark} diagnostics={[target]} />
    </div>,
  );

  await expect
    .element(screen.getByRole("tooltip"))
    .toHaveStyle({ backgroundColor: "rgb(1, 2, 3)" });
  expect(getComputedStyle(mark).textDecorationColor).toBe("rgb(4, 5, 6)");
});

test("explains every diagnostic under the pointer", async ({ createEditor }) => {
  const result = proofread("修正する。");
  const target = diagnosticFor(result, "修");
  const second = { ...target, id: "test:second", message: "もう 1 つの指摘" };
  const onHover = vi.fn<(hovered: HoveredDiagnostics | null) => void>();
  const onClose = vi.fn<() => void>();
  const editor = createEditor(result.source, [ManuscriptDiagnostics.configure({ onHover })]);
  editor.commands.setManuscriptDiagnostics({ ...result, diagnostics: [target, second] });

  await page.getByText("修", { exact: true }).hover();
  await expect.poll(() => onHover.mock.lastCall?.[0]?.diagnostics).toEqual([target, second]);
  const hovered = onHover.mock.lastCall?.[0];
  expect.assert(hovered !== null && hovered !== undefined);
  const screen = await render(<DiagnosticPopover {...hovered} onClose={onClose} />);
  const tooltip = screen.getByRole("tooltip");
  await expect.element(tooltip.getByText(target.message)).toBeVisible();
  await expect.element(tooltip.getByText(second.message)).toBeVisible();
  await userEvent.keyboard("{Escape}");

  expect(onClose).toHaveBeenCalledOnce();
  editor.commands.insertContentAt(1, "追記");
  expect(onHover).toHaveBeenLastCalledWith(null);
});

test("shows the diagnostics of each result, without passing them through React", async ({
  createEditor,
}) => {
  const hook = await renderHook(() => {
    const [source, setSource] = useState("修正する。");
    const manuscript = useManuscript({
      source,
      notation: "kakuyomu",
      settings: NovelCompositionSettings.defaults,
    });
    return { ...manuscript, setSource };
  });
  const { results, setSource } = hook.result.current;
  const createManuscriptEditor = () =>
    createEditor("修正する。", [
      ManuscriptUpdate.configure({ onSourceChange: setSource }),
      ManuscriptDiagnostics.configure({ results }),
    ]);
  const marksIn = (editor: Editor) =>
    editor.view.dom.querySelectorAll(".kgv-editor-diagnostic").length;

  const editor = createManuscriptEditor();
  await expect.poll(() => marksIn(editor), { timeout: 10_000 }).toBeGreaterThan(0);
  // 結果が届いたあとに作ったエディタ
  const lateEditor = createManuscriptEditor();
  await expect.poll(() => marksIn(lateEditor)).toBeGreaterThan(0);
  editor.commands.insertContentAt(1, "　");

  await expect.poll(() => marksIn(editor), { timeout: 10_000 }).toBe(0);
});
