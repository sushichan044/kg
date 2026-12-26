import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { expect, test as base, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { getManuscriptSource, ManuscriptKit, toManuscriptContent } from "./tiptap";
import type { ManuscriptKitOptions } from "./tiptap";

import "./styles.css";

type CreateEditor = (source: string, options: Partial<ManuscriptKitOptions>) => Editor;

const test = base.extend<{ createEditor: CreateEditor }>({
  createEditor: async ({}, use) => {
    const cleanups: Array<() => void> = [];
    await use((source, options) => {
      const element = document.createElement("div");
      document.body.append(element);
      const editor = new Editor({
        element,
        extensions: [StarterKit, ManuscriptKit.configure(options)],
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

test("adds every extension and passes the options on", async ({ createEditor }) => {
  const onSourceChange = vi.fn<(source: string) => void>();
  const editor = createEditor("　山脈", {
    manuscriptNotation: { notation: "pixiv" },
    manuscriptUpdate: { onSourceChange },
  });
  editor.commands.focus("end");

  editor.commands.setManuscriptRuby({ reading: "さんみゃく" });
  await userEvent.keyboard("{Enter}- a");

  const expected = "　[[rb:山脈 > さんみゃく]]\n　- a";
  await expect.poll(() => getManuscriptSource(editor)).toBe(expected);
  expect(onSourceChange).toHaveBeenLastCalledWith(expected);
  expect(editor.view.dom.querySelectorAll(".kgv-editor-lines > *")).toHaveLength(2);
});

test("leaves out the extensions set to false", async ({ createEditor }) => {
  const editor = createEditor("　a", { lineNumbers: false, paragraphIndent: false });
  editor.commands.focus("end");

  await userEvent.keyboard("{Enter}b");

  await expect.poll(() => getManuscriptSource(editor)).toBe("　a\nb");
  expect(editor.view.dom.querySelector(".kgv-editor-lines")).toBeNull();
});

test("subscribes to the results it was given", ({ createEditor }) => {
  const subscribe = vi.fn<() => () => void>(() => () => {});
  const results = {
    subscribe,
    getSnapshot: () => ({ output: null, pending: false, failure: null }),
    fixSource: () => null,
  };

  createEditor("a", { manuscriptDiagnostics: { results } });

  expect(subscribe).toHaveBeenCalledTimes(1);
});
