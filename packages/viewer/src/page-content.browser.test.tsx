import {
  composeManuscript,
  FontPreset,
  kakuyomuParser,
  NovelCompositionSettings,
  novelComposer,
  parseManuscript,
} from "@sushichan044/kg-core";
import type { ManuscriptDiagnostic } from "@sushichan044/kg-core";
import { proofreadManuscript, recommended } from "@sushichan044/kg-core/lint";
import { createRef } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { expect, test as base } from "vite-plus/test";

import { NovelViewer } from "./NovelViewer";
import type { NovelViewerProps, NovelViewHandle } from "./NovelViewer";
import type { RenderTypography } from "./typography";

import "./styles.css";

const defaults = NovelCompositionSettings.defaults;
const typography: RenderTypography = {
  fontFaces: [],
  fontPreset: defaults.appearance.fontPreset,
  fontFamily: FontPreset.of(defaults.appearance.fontPreset).family,
  dispose: () => {},
};

// 遠いページは空いた時間に描くので、遅い環境では既定の 1 秒に収まらない
const WHEN_IDLE = { timeout: 10_000 };

const PARAGRAPHS = Array.from({ length: 400 }, (_, index) => `　第${index}段落である。`);

function process(paragraphs: readonly string[], settings: NovelCompositionSettings = defaults) {
  const parsed = parseManuscript(paragraphs.join("\n"), { parser: kakuyomuParser });
  expect.assert(parsed.ok);
  const composed = composeManuscript(parsed.value, { composer: novelComposer, settings });
  expect.assert(composed.ok);
  const proofread = proofreadManuscript(composed.value, recommended);
  expect.assert(proofread.ok);
  return { composed: composed.value, diagnostics: proofread.value };
}

type Viewer = Readonly<{
  // act を使わずその場で描き、空いた時間に描く分と見分ける
  show: (props: Omit<NovelViewerProps, "typography">) => void;
  pages: () => HTMLElement[];
  drawn: () => Promise<void>;
}>;

const test = base.extend<{ viewer: Viewer }>({
  viewer: async ({}, use) => {
    const host = document.createElement("div");
    host.style.blockSize = "600px";
    document.body.append(host);
    const root: Root = createRoot(host);
    const pages = () => [...host.querySelectorAll<HTMLElement>(".kgv-page")];
    await use({
      show: (props) => {
        flushSync(() => {
          root.render(<NovelViewer {...props} typography={typography} />);
        });
      },
      pages,
      drawn: async () => {
        await expect
          .poll(() => pages().filter((page) => page.ariaBusy === "true").length, WHEN_IDLE)
          .toBe(0);
      },
    });
    root.unmount();
    host.remove();
  },
});

function textOf(page: HTMLElement | undefined): string {
  return page?.querySelector<HTMLElement>(".kgv-page-text")?.dataset["text"] ?? "";
}

test("draws the pages in view at once and the rest afterwards", async ({ viewer }) => {
  viewer.show(process(PARAGRAPHS));
  const first = viewer.pages().map((page) => page.ariaBusy === "true");
  await viewer.drawn();

  expect(first.length).toBeGreaterThan(6);
  expect(first.slice(0, 3)).toEqual([false, false, false]);
  expect(first.at(-1)).toBe(true);
  expect(viewer.pages().map(textOf).join("\n")).toContain("第399段落である。");
});

test("updates the page in view at once and the distant pages afterwards", async ({ viewer }) => {
  viewer.show(process(PARAGRAPHS));
  await viewer.drawn();

  viewer.show(process(["　追記した。", ...PARAGRAPHS.slice(0, -1), "　書き直した。"]));
  const immediate = textOf(viewer.pages()[0]);

  expect(immediate).toContain("追記した。");
  await expect.poll(() => textOf(viewer.pages().at(-1)), WHEN_IDLE).toContain("書き直した。");
  await expect
    .poll(
      () =>
        viewer
          .pages()
          .map(textOf)
          .join("\n")
          .match(/第\d+段落/gu),
      WHEN_IDLE,
    )
    .toEqual(Array.from({ length: 399 }, (_, index) => `第${index}段落`));
});

test("draws the last pages at once when the manuscript gets shorter than the page in view", async ({
  viewer,
}) => {
  const ref = createRef<NovelViewHandle>();
  viewer.show({ ...process(PARAGRAPHS), ref });
  await viewer.drawn();
  ref.current?.scrollToPage(viewer.pages().length - 1);
  await expect.poll(() => ref.current?.getVisiblePage(), WHEN_IDLE).toBe(viewer.pages().length - 1);

  viewer.show({ ...process(["　短くした。"]), ref });

  expect(viewer.pages().map((page) => textOf(page).trimEnd())).toEqual(["　短くした。"]);
});

test("keeps the elements of pages whose text only moved within the source", async ({ viewer }) => {
  // 診断のあるページは、診断の位置が動くので描き直す
  viewer.show({ composed: process(PARAGRAPHS).composed });
  await viewer.drawn();
  const last = viewer.pages().at(-1);
  expect.assert(last !== undefined);
  const mutations: MutationRecord[] = [];
  const observer = new MutationObserver((records) => mutations.push(...records));
  observer.observe(last, { attributes: true, characterData: true, childList: true, subtree: true });

  viewer.show({
    composed: process(["　第0段落だった。長い。", ...PARAGRAPHS.slice(1)]).composed,
  });
  await expect.poll(() => textOf(viewer.pages()[0]), WHEN_IDLE).toContain("第0段落だった。");
  await new Promise((resolve) => {
    setTimeout(resolve, 300);
  });
  observer.disconnect();

  expect(mutations).toEqual([]);
});

test("moves to a diagnostic on a page that is not drawn yet", async ({ viewer }) => {
  const ref = createRef<NovelViewHandle>();
  const { composed, diagnostics } = process([...PARAGRAPHS, "「三点リーダーが奇数………。」"]);
  const target: ManuscriptDiagnostic | undefined = diagnostics.at(-1);
  expect.assert(target !== undefined);
  viewer.show({ composed, diagnostics, ref });
  expect.assert(viewer.pages().at(-1)?.ariaBusy === "true");

  ref.current?.scrollToDiagnostic(target.id);

  await expect
    .poll(() => {
      const band = document.querySelector(`[data-diagnostic-id="${CSS.escape(target.id)}"]`);
      const top = band?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY;
      return top >= 0 && top < 600;
    }, WHEN_IDLE)
    .toBe(true);
});

test("moves to a diagnostic that a distant page drew before the pages in view", async ({
  viewer,
}) => {
  const ref = createRef<NovelViewHandle>();
  const before = process(PARAGRAPHS, NovelCompositionSettings.forPaper("a6", defaults));
  const after = process(PARAGRAPHS, NovelCompositionSettings.forPaper("a5", defaults));
  const pageOf = ({ composed }: typeof before, { range }: ManuscriptDiagnostic) =>
    composed.layout.pages.findIndex(
      (page) => page.range !== null && range.graphemes.start < page.range.graphemes.end,
    );
  const target = after.diagnostics.find(
    (diagnostic) => pageOf(before, diagnostic) > 2 && pageOf(after, diagnostic) === 2,
  );
  expect.assert(target !== undefined);
  viewer.show({ ...before, ref });
  await viewer.drawn();

  viewer.show({ ...after, ref });
  await expect.poll(() => textOf(viewer.pages().at(-1)), WHEN_IDLE).toContain("第399段落である。");
  ref.current?.scrollToDiagnostic(target.id);

  await expect.poll(() => ref.current?.getVisiblePage(), WHEN_IDLE).toBe(2);
});
