import { BookSettings } from "@sushichan044/kg-core";
import { expect, test as base, vi } from "vite-plus/test";
import { render, renderHook } from "vitest-browser-react";

import "./styles.css";
import type { BookOutput } from "./book-session";
import { createMainThreadEngine, createWorkerEngine } from "./manuscript-engine";
import type { BookInput, BookRequest } from "./manuscript-pipeline";
import { NovelViewer } from "./NovelViewer";
import { useBook } from "./use-book";

const createWorker = () =>
  new Worker(new URL("./fixtures/kg.worker.ts", import.meta.url), { type: "module" });

const paragraphs = (label: string, count: number) =>
  Array.from({ length: count }, (_, index) => `　${label}の第${index}段落である。`).join("\n");

const BOOK: BookInput = {
  title: "夜の図書館",
  author: "山田",
  parts: [
    { kind: "title-page", back: "blank" },
    { kind: "section", title: "鍵", source: paragraphs("鍵", 60), notation: "kakuyomu" },
    // 前のセクションと同じ位置に指摘が出る
    { kind: "section", title: "窓", source: "「三点リーダーが奇数…」", notation: "kakuyomu" },
  ],
};

const SETTINGS = BookSettings.defaults;
const PX_PER_MM = 96 / 25.4;

const test = base.extend<{ output: BookOutput }>({
  output: async ({}, use) => {
    const { result } = await renderHook(() =>
      // 描画のたびに作り直した関数を渡しても、描画が止まる
      useBook({
        book: BOOK,
        settings: SETTINGS,
        content: { folio: ({ page }) => `${page.number}` },
        worker: createWorker,
      }),
    );
    const output = await vi.waitUntil(() => result.current.output, { timeout: 10_000 });
    await use(output);
  },
});

async function show(output: BookOutput, showGrid = false): Promise<HTMLElement[]> {
  const { container } = await render(
    <div style={{ blockSize: "600px" }}>
      <NovelViewer
        composed={output.composed}
        typography={output.typography}
        diagnostics={output.diagnostics}
        showGrid={showGrid}
        spread
      />
    </div>,
  );
  const pages = [...container.querySelectorAll<HTMLElement>(".kgv-page")];
  await expect
    .poll(() => pages.filter(({ ariaBusy }) => ariaBusy === "true").length, { timeout: 10_000 })
    .toBe(0);
  return pages;
}

function find(root: ParentNode | undefined, selector: string): HTMLElement {
  const element = root?.querySelector<HTMLElement>(selector);
  expect.assert(element != null, `expected ${selector}`);
  return element;
}

test("composes a book in the worker like the main thread, also after an edit", async () => {
  const worker = createWorkerEngine(createWorker);
  const main = createMainThreadEngine();
  const requestOf = (first: string): BookRequest => ({
    outline: {
      title: "本",
      author: "山田",
      sectionCount: 2,
      parts: [
        { kind: "section", title: "一", author: "山田" },
        { kind: "section", title: "二", author: "山田" },
      ],
    },
    parts: [
      { kind: "section", source: first, notation: "pixiv", opening: [{ text: "一", scale: 2 }] },
      { kind: "section", source: paragraphs("二", 80), notation: "pixiv", opening: [] },
    ],
    settings: SETTINGS.composition,
  });

  const processBoth = async (request: BookRequest) => {
    const [viaWorker, direct] = await Promise.all([
      worker.processBook(request),
      main.processBook(request),
    ]);
    expect.assert(viaWorker.ok && direct.ok);
    return { viaWorker: viaWorker.value, direct: direct.value };
  };

  const first = await processBoth(requestOf("　夜だった。"));
  const edited = await processBoth(requestOf("　夜だった。\n　朝になった。"));

  expect(first.viaWorker).toEqual(first.direct);
  expect(edited.viaWorker).toEqual(edited.direct);
  worker.dispose();
  main.dispose();
});

test("draws each page on the side of its number", async ({ output }) => {
  const pages = await show(output);

  const drawn = pages.map((page) => [
    page.dataset["pageSide"],
    page.querySelector<HTMLElement>(".kgv-folio")?.dataset["text"],
    page.querySelector<HTMLElement>(".kgv-running-head")?.dataset["text"],
    page.querySelectorAll(".kgv-opening-line").length,
  ]);
  expect(drawn).toEqual([
    ["left", "1", undefined, 2],
    ["right", undefined, undefined, 0],
    ["left", "3", undefined, 1],
    ["right", "4", "夜の図書館", 0],
    ["left", "5", undefined, 1],
  ]);
});

test("places the folio on the fore-edge, one character above the text area", async ({ output }) => {
  const pages = await show(output);
  const { cellSizeMm, topMm, outerMm } = output.composed.geometry;

  const page = pages[3];
  expect.assert(page !== undefined);
  const paper = page.getBoundingClientRect();
  const folio = find(page, ".kgv-folio").getBoundingClientRect();
  const head = find(page, ".kgv-running-head").getBoundingClientRect();
  expect(paper.right - folio.right).toBeCloseTo(outerMm * PX_PER_MM, 0);
  expect(paper.top + topMm * PX_PER_MM - folio.bottom).toBeCloseTo(cellSizeMm * PX_PER_MM, 0);
  expect(head.right).toBeLessThan(folio.left);
});

test("draws the opening beside the body across the column blocks", async ({ output }) => {
  const pages = await show(output, true);

  const page = pages[2];
  const title = find(page, ".kgv-opening .kgv-cell").getBoundingClientRect();
  const body = find(page, ".kgv-line:not([data-padding]) .kgv-cell").getBoundingClientRect();
  const { cellSizeMm } = output.composed.geometry;
  expect(title.width).toBeCloseTo(cellSizeMm * 1.3 * PX_PER_MM, 0);
  expect(title.left).toBeGreaterThan(body.right);
  // 題の下に本文の罫線を通さない
  const reserved = [...(page?.querySelectorAll(".kgv-line[data-padding]") ?? [])].slice(0, 2);
  expect(reserved.map((line) => line.querySelector(".kgv-line-rules"))).toEqual([null, null]);
});

test("reads the opening aloud before the body", async ({ output }) => {
  const pages = await show(output);

  expect(find(pages[2], ".kgv-page-text").dataset["text"]).toMatch(/^鍵\n/u);
});

test("marks a diagnostic only in the section it belongs to", async ({ output }) => {
  const pages = await show(output);

  expect(output.diagnostics.map(({ part }) => part)).toContain(2);
  const marked = pages.flatMap((page, index) =>
    page.querySelector(".kgv-diagnostic-band") === null ? [] : [index],
  );
  expect(marked).toEqual([4]);
});
