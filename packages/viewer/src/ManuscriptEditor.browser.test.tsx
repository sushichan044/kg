import { parseManuscript } from "@sushichan044/kg-core";
import { createDefaultProofreadingRules, proofreadManuscript } from "@sushichan044/kg-core/lint";
import { createRef } from "react";
import { expect, test, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { ManuscriptEditor } from "./ManuscriptEditor";
import type { ManuscriptEditorHandle } from "./ManuscriptEditor";

import "./styles.css";
import "./editor.css";

const name = "原稿本文";

function proofread(source: string) {
  const parsed = parseManuscript(source);
  expect.assert(parsed.ok);
  const report = proofreadManuscript(parsed.value, { rules: createDefaultProofreadingRules() });
  expect.assert(report.ok);
  return { source, items: report.value };
}

function diagnosticFor(diagnostics: ReturnType<typeof proofread>, text: string) {
  const start = diagnostics.source.indexOf(text);
  const found = diagnostics.items.find(({ range }) => range.source.start === start);
  expect.assert(found !== undefined);
  return found;
}

function markedTexts(container: Element): Array<string | null> {
  return [...container.querySelectorAll(".kgv-editor-diagnostic")].map((mark) => mark.textContent);
}

function clipboardEvent(type: "copy" | "paste", data: Readonly<Record<string, string>> = {}) {
  const clipboardData = new DataTransfer();
  for (const [format, value] of Object.entries(data)) clipboardData.setData(format, value);
  return new ClipboardEvent(type, { bubbles: true, cancelable: true, clipboardData });
}

test("reports the edited source, one line per paragraph", async () => {
  const onSourceChange = vi.fn<(source: string) => void>();
  const screen = await render(
    <ManuscriptEditor autoFocus defaultSource="" onSourceChange={onSourceChange} />,
  );
  await expect.element(screen.getByRole("textbox", { name })).toHaveFocus();

  await userEvent.keyboard("a{Enter}{Enter}b{Shift>}{Enter}{/Shift}c");

  await expect.poll(() => onSourceChange.mock.lastCall?.[0]).toBe("a\n\nb\nc");
});

test("undoes and redoes an edit", async () => {
  const onSourceChange = vi.fn<(source: string) => void>();
  const screen = await render(
    <ManuscriptEditor autoFocus defaultSource="" onSourceChange={onSourceChange} />,
  );
  await expect.element(screen.getByRole("textbox", { name })).toHaveFocus();
  await userEvent.keyboard("a");

  await userEvent.keyboard("{ControlOrMeta>}z{/ControlOrMeta}");
  const undone = onSourceChange.mock.lastCall?.[0];
  await userEvent.keyboard("{ControlOrMeta>}y{/ControlOrMeta}");
  const redone = onSourceChange.mock.lastCall?.[0];

  expect(undone).toBe("");
  expect(redone).toBe("a");
});

test("pastes only the plain text and keeps blank lines", async () => {
  const onSourceChange = vi.fn<(source: string) => void>();
  const screen = await render(
    <ManuscriptEditor defaultSource="" onSourceChange={onSourceChange} />,
  );
  const editor = screen.getByRole("textbox", { name });
  await expect.element(editor).toBeVisible();

  editor.element().dispatchEvent(
    clipboardEvent("paste", {
      "text/plain": "　前半\r\n\r\n　後半\r\n",
      "text/html": "<b>書式付きの別テキスト</b>",
    }),
  );

  expect(onSourceChange).toHaveBeenLastCalledWith("　前半\n\n　後半\n");
});

test("copies the selected source with its line breaks", async () => {
  const source = "\n　前半\n\n　後半\n\n";
  const screen = await render(<ManuscriptEditor defaultSource={source} />);
  const editor = screen.getByRole("textbox", { name });
  await editor.click();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  const copy = clipboardEvent("copy");

  editor.element().dispatchEvent(copy);

  expect(copy.clipboardData?.getData("text/plain")).toBe(source);
});

test("withholds the source until the IME composition is committed", async () => {
  const onSourceChange = vi.fn<(source: string) => void>();
  const onComposingChange = vi.fn<(composing: boolean) => void>();
  const screen = await render(
    <ManuscriptEditor
      autoFocus
      defaultSource=""
      onSourceChange={onSourceChange}
      onComposingChange={onComposingChange}
    />,
  );
  const editor = screen.getByRole("textbox", { name });
  await expect.element(editor).toHaveFocus();
  const element = editor.element();

  element.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
  document.execCommand("insertText", false, "かな");
  await expect.element(editor).toHaveTextContent("かな");
  const callsWhileComposing = onSourceChange.mock.calls.length;
  element.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "かな" }));

  expect(callsWhileComposing).toBe(0);
  await expect.poll(() => onSourceChange.mock.lastCall?.[0]).toBe("かな");
  await expect.poll(() => onComposingChange.mock.calls).toEqual([[true], [false]]);
});

test("marks diagnostics, explains the hovered one, and selects one by id", async () => {
  const diagnostics = proofread("　😀です。\n\n修正する。");
  const target = diagnosticFor(diagnostics, "修");
  const ref = createRef<ManuscriptEditorHandle>();
  const screen = await render(
    <ManuscriptEditor ref={ref} defaultSource={diagnostics.source} diagnostics={diagnostics} />,
  );
  const mark = screen.getByText("修", { exact: true });
  await expect.element(mark).toHaveClass(`kgv-editor-${target.severity}`);

  ref.current?.selectDiagnostic(target.id);
  await mark.hover();

  await expect.poll(() => window.getSelection()?.toString()).toBe("修");
  await expect.element(screen.getByRole("tooltip").getByText(target.message)).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(screen.getByRole("tooltip")).not.toBeInTheDocument();
});

test("explains every diagnostic that overlaps the hovered text", async () => {
  const base = proofread("修正する。");
  const target = diagnosticFor(base, "修");
  const second = { ...target, id: "test:second", message: "もう 1 つの指摘" };
  const diagnostics = { ...base, items: [target, second] };
  const screen = await render(
    <ManuscriptEditor defaultSource={diagnostics.source} diagnostics={diagnostics} />,
  );

  await screen.getByText("修", { exact: true }).hover();

  const tooltip = screen.getByRole("tooltip");
  await expect.element(tooltip.getByText(target.message)).toBeVisible();
  await expect.element(tooltip.getByText(second.message)).toBeVisible();
});

test("keeps marks on their text while editing and ignores outdated diagnostics", async () => {
  const diagnostics = proofread("　前の行。\n修正する。");
  const target = diagnosticFor(diagnostics, "修");
  const only = { ...diagnostics, items: [target] };
  const screen = await render(
    <ManuscriptEditor autoFocus defaultSource={only.source} diagnostics={only} />,
  );
  const editor = screen.getByRole("textbox", { name });
  await expect.element(editor).toHaveFocus();
  await expect.poll(() => markedTexts(screen.container)).toEqual(["修"]);

  await userEvent.keyboard("abc");
  await screen.rerender(
    <ManuscriptEditor autoFocus defaultSource={only.source} diagnostics={{ ...only, items: [] }} />,
  );

  await expect.element(editor).toMatchTextContent(/^abc/u);
  expect(markedTexts(screen.container)).toEqual(["修"]);
});

test("clears the marks when the diagnostics are removed", async () => {
  const diagnostics = proofread("修正する。");
  const screen = await render(
    <ManuscriptEditor defaultSource={diagnostics.source} diagnostics={diagnostics} />,
  );
  await expect.poll(() => markedTexts(screen.container)).not.toEqual([]);

  await screen.rerender(<ManuscriptEditor defaultSource={diagnostics.source} diagnostics={null} />);

  await expect.poll(() => markedTexts(screen.container)).toEqual([]);
});
