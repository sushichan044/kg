import { exportPageImages } from "@sushichan044/kg-viewer/export";
import type { PageImage } from "@sushichan044/kg-viewer/export";
import { RouterProvider } from "react-router/dom";
import { expect, test as base, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { loadManuscriptPreferences } from "./lib/storage";
import { createAppRouter } from "./router";

import "@sushichan044/kg-viewer/styles.css";
import "./styles/index.css";

vi.mock(import("@sushichan044/kg-viewer/export"), { spy: true });

const nativeFetch = window.fetch.bind(window);

const waitFor = (assertion: () => void) => vi.waitFor(assertion, { timeout: 10000 });

const source = [
  "　静かな机に、原稿用紙を広げた。",
  "「これでいいのかな？」",
  "直すべき段落はここにある。",
  "「三点リーダーが奇数………。」",
  "　数字は2026年のままになっている。",
].join("\n");
const pixivSource = "[[rb:漢字 > かんじ]][b:太字][i:斜体][[emphasismark:強調>・]]";
const kakuyomuSource = "漢字《かんじ》";

const files = [
  { id: "novel", path: "testdata/novel.txt" },
  { id: "shared", path: "共有 原稿.txt" },
];

class FakeEventSource {
  static latest: FakeEventSource | undefined;
  readonly #listeners = new Map<string, EventListenerOrEventListenerObject>();

  constructor() {
    FakeEventSource.latest = this;
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
    this.#listeners.set(type, listener);
  }

  emit(type: string, data: string) {
    const listener = this.#listeners.get(type);
    if (typeof listener === "function") {
      listener(new MessageEvent(type, { data }));
    } else {
      listener?.handleEvent(new MessageEvent(type, { data }));
    }
  }

  close() {}
}

type FileEntry = (typeof files)[number];

const revisionOf = (content: string) => `"${encodeURIComponent(content)}"`;

// ビューアーは読み上げ用の本文を、選択範囲に入らないよう生成コンテンツで描く
function accessibleText(element: Element): string {
  const content = getComputedStyle(element, "::before").content;
  if (content === "none" || content === "normal") return "";
  return JSON.parse(content.replaceAll("\\a ", "\\n")) as string;
}

type Fixtures = {
  novelSource: { current: string };
  api: { files: readonly FileEntry[]; catalogFails: boolean; failingContent: Set<string> };
  fontRequest: { failure: boolean; gate: Promise<void> | null };
  browserEnvironment: undefined;
  renderApp: () => Promise<RenderResult>;
  gateRequest: (pattern: string) => () => void;
  watchLoadingText: (target: Node) => { readonly seen: boolean };
};

const test = base.extend<Fixtures>({
  novelSource: async ({}, use) => {
    await use({ current: source });
  },
  fontRequest: async ({}, use) => {
    await use({ failure: false, gate: null });
  },
  api: async ({}, use) => {
    await use({ files, catalogFails: false, failingContent: new Set() });
  },
  browserEnvironment: [
    async ({ novelSource, fontRequest, api }, use) => {
      window.history.replaceState(null, "", "/");
      localStorage.clear();
      sessionStorage.clear();
      FakeEventSource.latest = undefined;
      vi.stubGlobal("EventSource", FakeEventSource);
      const originalFetch = window.fetch.bind(window);
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = input instanceof Request ? input.url : input.toString();
          if (url.includes("RinMincho-Regular")) {
            if (fontRequest.gate !== null) await fontRequest.gate;
            if (fontRequest.failure) return new Response("unavailable", { status: 503 });
          }
          if (url.endsWith("/_/api/files")) {
            if (api.catalogFails) throw new Error("catalog unavailable");
            if (init?.method === "POST") {
              expect.assert(typeof init.body === "string");
              const { name } = JSON.parse(init.body) as { name: string };
              const file = { id: `new-${name}`, path: `testdata/${name}.txt` };
              if (api.files.some(({ path }) => path === file.path))
                return new Response("exists", { status: 409 });
              api.files = [...api.files, file];
              return new Response(JSON.stringify(file));
            }
            return new Response(JSON.stringify(api.files), {
              headers: { "content-type": "application/json" },
            });
          }
          if (url.endsWith("/rename")) {
            expect.assert(typeof init?.body === "string");
            const { name } = JSON.parse(init.body) as { name: string };
            const id = url.split("/").at(-2);
            const file = { id: `renamed-${name}`, path: `testdata/${name}.txt` };
            api.files = api.files.map((entry) => (entry.id === id ? file : entry));
            // サーバーは応答より先に、一覧が変わったことを知らせる
            FakeEventSource.latest?.emit("update", "{}");
            return new Response(JSON.stringify(file));
          }

          if (url.includes("/_/api/files/")) {
            if ([...api.failingContent].some((id) => url.includes(`/_/api/files/${id}/`)))
              return new Response("unavailable", { status: 503 });
            const content = url.includes("/shared/")
              ? "共有本文"
              : url.includes("/new-")
                ? ""
                : novelSource.current;
            if (init?.method === "PUT") {
              if (new Headers(init.headers).get("If-Match") !== revisionOf(content))
                return new Response("changed", { status: 412 });
              expect.assert(typeof init.body === "string");
              novelSource.current = init.body;
              return new Response(null, {
                status: 204,
                headers: { ETag: revisionOf(init.body) },
              });
            }
            return new Response(content, { headers: { ETag: revisionOf(content) } });
          }
          return originalFetch(input, init);
        }),
      );

      await use(undefined);

      vi.unstubAllGlobals();
    },
    { auto: true },
  ],
  renderApp: async ({}, use) => {
    const routers: Array<ReturnType<typeof createAppRouter>> = [];
    await use(async () => {
      const router = createAppRouter();
      routers.push(router);
      return render(<RouterProvider router={router} useTransitions />);
    });
    for (const router of routers) router.dispose();
  },
  gateRequest: async ({}, use) => {
    await use((pattern) => {
      let resolve = () => {};
      const promise = new Promise<void>((done) => {
        resolve = done;
      });
      const forward = window.fetch;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = input instanceof Request ? input.url : input.toString();
          if (url.includes(pattern)) await promise;
          return forward(input, init);
        }),
      );
      return () => {
        resolve();
      };
    });
  },
  watchLoadingText: async ({}, use) => {
    const observers: MutationObserver[] = [];
    await use((target) => {
      const watch = { seen: false };
      const observer = new MutationObserver(() => {
        if (target.textContent?.includes("書体を読み込んでいます…")) watch.seen = true;
      });
      observer.observe(target, { childList: true, subtree: true, characterData: true });
      observers.push(observer);
      return watch;
    });
    for (const observer of observers) observer.disconnect();
  },
});

test.for([
  { layout: "beside the panes", width: 1280 },
  { layout: "below the panes", width: 1000 },
  { layout: "below the pane on a phone", width: 390 },
])(
  "opens diagnostics $layout without covering the manuscript",
  async ({ width }, { renderApp }) => {
    await page.viewport(width, 800);
    const screen = await renderApp();

    await screen.getByRole("button", { name: "指摘 4件" }).click();

    const panel = screen.getByRole("complementary", { name: "指摘" });
    await expect.element(panel).toBeVisible();
    const { left, top, right, bottom } = panel.element().getBoundingClientRect();
    expect(right).toBeLessThanOrEqual(width);
    expect(bottom).toBeLessThanOrEqual(800);
    const panes = [...screen.container.querySelectorAll(".pane-editor, .pane-preview")]
      .map((pane) => pane.getBoundingClientRect())
      .filter((pane) => pane.width > 0);
    expect(panes).not.toHaveLength(0);
    for (const pane of panes) expect(pane.right <= left || pane.bottom <= top).toBe(true);
  },
);

test("moves to the manuscript from a diagnostic", async ({ renderApp }) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();
  await screen.getByRole("button", { name: "指摘 4件" }).click();
  const panel = screen.getByRole("complementary", { name: "指摘" });

  await panel
    .getByRole("button", { name: /行.*列の本文へ移動/ })
    .nth(3)
    .click();

  await waitFor(() => {
    const active = screen.container.querySelectorAll(".kgv-cell[data-diagnostic-active]");
    expect(active).toHaveLength(1);
    const [cell] = active;
    expect.assert(cell !== undefined);
    expect(cell.textContent).toBe("2026");
    expect(
      screen.container.querySelectorAll(".kgv-diagnostic-band[data-diagnostic-active]"),
    ).toHaveLength(1);
  });
});

// モバイル用ツールバーは、52rem（832px）のブレークポイントを下回ったときだけ表示される。
// クリックが画面上に実在するコントロールに当たるよう、これより狭いビューポートが要る。
test("opens compact file, settings, and diagnostics sheets", async ({ renderApp }) => {
  await page.viewport(600, 900);
  const screen = await renderApp();

  await waitFor(() => {
    const label = screen.container.querySelector(".mobile-toolbar strong");
    expect.assert(label !== null, "mobile toolbar label did not render");
    expect(label.textContent).toBe("novel.txt");
  });

  await waitFor(() => {
    expect(
      screen.container.querySelector('.mobile-toolbar [aria-label="指摘 4件"]'),
    ).not.toBeNull();
  });
  const buttons = Array.from(
    screen.container.querySelectorAll<HTMLButtonElement>(".mobile-toolbar button"),
  );
  expect(buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual([
    "ファイル",
    "novel.txt",
    "プレビューを表示",
    "PNGをZIPで書き出す",
    "指摘 4件",
    "設定",
  ]);

  await screen.getByRole("button", { name: "設定" }).click();
  const settingsDialog = page.getByRole("dialog", { name: "設定" });
  await expect.element(settingsDialog).toBeVisible();
  await settingsDialog.getByRole("button", { name: "設定を閉じる" }).click();

  await screen.getByRole("button", { name: "指摘 4件" }).click();
  const diagnosticsPanel = page.getByRole("complementary", { name: "指摘" });
  await expect.element(diagnosticsPanel).toBeVisible();
  expect(screen.container.querySelector('[role="dialog"]')).toBeNull();
});

test("updates the shared URL when another file is selected", async ({ renderApp }) => {
  window.history.replaceState(
    null,
    "",
    "/?mode=preview&file=%E5%85%B1%E6%9C%89+%E5%8E%9F%E7%A8%BF.txt#preview",
  );
  const screen = await renderApp();

  await waitFor(() => {
    const label = screen.container.querySelector(".toolbar-label");
    expect.assert(label !== null, "toolbar label did not render");
    expect(label.textContent).toBe("共有 原稿.txt");
  });

  const fileListItem = screen.container.querySelector<HTMLAnchorElement>(
    ".sidebar .file-list__item",
  );
  expect.assert(fileListItem !== null, "sidebar has no file list item");

  fileListItem.click();

  await waitFor(() => {
    expect(new URL(window.location.href).searchParams.get("file")).toBe("testdata/novel.txt");
  });
  expect(new URL(window.location.href).searchParams.get("mode")).toBe("preview");
});

test("moves the sidebar highlight on click and keeps the current preview until the file loads", async ({
  renderApp,
  gateRequest,
}) => {
  await page.viewport(1280, 800);
  const release = gateRequest("/_/api/files/shared/content");
  const screen = await renderApp();
  const sidebar = screen.getByRole("complementary", { name: "ワークスペース" });
  const novelLink = sidebar.getByRole("link", { name: "testdata/novel.txt", exact: true });
  const sharedLink = sidebar.getByRole("link", { name: "共有 原稿.txt", exact: true });
  const preview = screen.getByRole("main");
  const exportButton = screen.getByRole("button", { name: "PNGをZIPで書き出す" }).first();
  await expect.element(exportButton).toBeEnabled();

  await sharedLink.click();

  await expect.element(sharedLink).toHaveAttribute("aria-current", "page");
  await expect.element(novelLink).not.toHaveAttribute("aria-current");
  await expect.element(preview).toHaveAttribute("aria-busy", "true");
  await expect.element(exportButton).toBeDisabled();
  expect(screen.container.querySelector(".toolbar-label")).toHaveTextContent("testdata/novel.txt");
  expect(screen.container.querySelector(".kgv-viewer")).not.toBeNull();

  release();

  await waitFor(() => {
    expect(screen.container.querySelector(".toolbar-label")).toHaveTextContent("共有 原稿.txt");
  });
  await expect.element(preview).toHaveAttribute("aria-busy", "false");
  await expect.element(exportButton).toBeEnabled();
});

test("normalizes an unknown URL file to the first available file", async ({ renderApp }) => {
  window.history.replaceState(null, "", "/?file=missing.txt");

  const screen = await renderApp();

  await waitFor(() => {
    const label = screen.container.querySelector(".toolbar-label");
    expect.assert(label !== null, "toolbar label did not render");
    expect(label.textContent).toBe("testdata/novel.txt");
    expect(new URL(window.location.href).searchParams.get("file")).toBe("testdata/novel.txt");
  });
});

test("synchronizes the URL after a failed initial catalog load is refreshed", async ({
  api,
  renderApp,
}) => {
  api.catalogFails = true;
  const screen = await renderApp();
  await expect.element(screen.getByText("ファイル一覧を取得できませんでした")).toBeVisible();
  expect.assert(FakeEventSource.latest !== undefined, "event source did not initialize");
  api.catalogFails = false;
  api.files = [files[1]].filter((file) => file !== undefined);

  FakeEventSource.latest.emit("update", "{}");

  await waitFor(() => {
    const label = screen.container.querySelector(".toolbar-label");
    expect.assert(label !== null, "toolbar label did not render");
    expect(label.textContent).toBe("共有 原稿.txt");
    expect(new URL(window.location.href).searchParams.get("file")).toBe("共有 原稿.txt");
  });
});

test("keeps the newest catalog when an older request finishes last", async ({ renderApp }) => {
  let catalogRequests = 0;
  let resolveInitialCatalog: ((response: Response) => void) | undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url.endsWith("/_/api/files")) {
        catalogRequests += 1;
        if (catalogRequests === 1) {
          return new Promise<Response>((resolve) => {
            resolveInitialCatalog = resolve;
          });
        }
        return Promise.resolve(
          new Response(JSON.stringify([files[1]]), {
            headers: { "content-type": "application/json" },
          }),
        );
      }

      if (!url.includes("/_/api/")) return nativeFetch(input);
      return Promise.resolve(new Response("共有本文"));
    }),
  );

  const screen = await renderApp();

  await waitFor(() => {
    expect(FakeEventSource.latest).toBeDefined();
  });
  expect.assert(FakeEventSource.latest !== undefined, "event source did not initialize");

  FakeEventSource.latest.emit("update", "{}");

  await waitFor(() => {
    const label = screen.container.querySelector(".toolbar-label");
    expect.assert(label !== null, "toolbar label did not render");
    expect(label.textContent).toBe("共有 原稿.txt");
  });

  expect.assert(resolveInitialCatalog !== undefined, "initial catalog request was not issued");
  resolveInitialCatalog(
    new Response(JSON.stringify([files[0]]), {
      headers: { "content-type": "application/json" },
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 0));

  const label = screen.container.querySelector(".toolbar-label");
  expect.assert(label !== null, "toolbar label did not render");
  expect(label.textContent).toBe("共有 原稿.txt");
  expect(new URL(window.location.href).searchParams.get("file")).toBe("共有 原稿.txt");
});

test("shows a content failure instead of an empty manuscript and opens another file", async ({
  api,
  renderApp,
}) => {
  await page.viewport(1280, 800);
  api.failingContent.add("novel");

  const screen = await renderApp();

  await expect
    .element(
      screen
        .getByRole("main")
        .getByRole("alert")
        .getByText("本文を取得できませんでした", { exact: true }),
    )
    .toBeVisible();
  expect(screen.getByRole("button", { name: "PNGをZIPで書き出す" }).elements()).toHaveLength(0);
  expect(screen.container.querySelector(".kgv-viewer")).toBeNull();
  const sidebar = screen.getByRole("complementary", { name: "ワークスペース" });
  await expect
    .element(sidebar.getByRole("link", { name: "testdata/novel.txt", exact: true }))
    .toHaveAttribute("aria-current", "page");

  await sidebar.getByRole("link", { name: "共有 原稿.txt", exact: true }).click();

  await waitFor(() => {
    const label = screen.container.querySelector(".toolbar-label");
    expect.assert(label !== null, "toolbar label did not render");
    expect(label.textContent).toBe("共有 原稿.txt");
    const text = screen.container.querySelector(".kgv-visually-hidden");
    expect.assert(text !== null, "accessible viewer text did not render");
    expect(accessibleText(text).trim()).toBe("共有本文");
  });
});

test("reloads the content from the content failure", async ({ api, renderApp }) => {
  await page.viewport(1280, 800);
  api.failingContent.add("novel");
  const screen = await renderApp();
  const reload = screen.getByRole("main").getByRole("button", { name: "再読み込み", exact: true });
  await expect.element(reload).toBeVisible();
  api.failingContent.clear();

  await reload.click();

  await waitFor(() => {
    expect(screen.container.querySelector(".kgv-viewer")).not.toBeNull();
  });
  expect(screen.getByRole("main").getByRole("alert").elements()).toHaveLength(0);
});

// モバイルではサイドバーもツールバーも出ないので、失敗の表示からファイルを選び直せる必要がある
test("opens another file from the content failure on a compact screen", async ({
  api,
  renderApp,
}) => {
  await page.viewport(600, 900);
  api.failingContent.add("novel");
  const screen = await renderApp();
  const chooseFile = screen.getByRole("button", { name: "ファイルを選ぶ", exact: true });
  await expect.element(chooseFile).toBeVisible();

  await chooseFile.click();
  await page.getByRole("combobox", { name: "ファイル名を検索" }).fill("共有");
  await userEvent.keyboard("{Enter}");

  await waitFor(() => {
    const label = screen.container.querySelector(".mobile-toolbar strong");
    expect.assert(label !== null, "mobile toolbar label did not render");
    expect(label.textContent).toBe("共有 原稿.txt");
  });
});

test("selects the file switched to and refreshes the file list when its content fails", async ({
  api,
  renderApp,
}) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();
  const sidebar = screen.getByRole("complementary", { name: "ワークスペース" });
  await waitFor(() => {
    expect(screen.container.querySelector(".kgv-viewer")).not.toBeNull();
  });
  api.files = [...files, { id: "added", path: "追加.txt" }];
  api.failingContent.add("shared");

  await sidebar.getByRole("link", { name: "共有 原稿.txt", exact: true }).click();

  await expect
    .element(screen.getByRole("main").getByText("本文を取得できませんでした", { exact: true }))
    .toBeVisible();
  await expect
    .element(sidebar.getByRole("link", { name: "共有 原稿.txt", exact: true }))
    .toHaveAttribute("aria-current", "page");
  await expect.element(sidebar.getByRole("link", { name: "追加.txt", exact: true })).toBeVisible();
  expect(screen.container.querySelector(".kgv-viewer")).toBeNull();
});

test("shows the catalog failure when a refresh fails and recovers on reload", async ({
  api,
  renderApp,
}) => {
  const screen = await renderApp();
  await waitFor(() => {
    const label = screen.container.querySelector(".toolbar-label");
    expect.assert(label !== null, "toolbar label did not render");
    expect(label.textContent).toBe("testdata/novel.txt");
  });
  expect.assert(FakeEventSource.latest !== undefined, "event source did not initialize");
  api.catalogFails = true;

  FakeEventSource.latest.emit("update", "{}");

  await expect.element(screen.getByText("ファイル一覧を取得できませんでした")).toBeVisible();
  expect(screen.container.querySelector(".kgv-viewer")).toBeNull();
  api.catalogFails = false;

  await screen.getByRole("button", { name: "再読み込み", exact: true }).click();

  await waitFor(() => {
    const label = screen.container.querySelector(".toolbar-label");
    expect.assert(label !== null, "toolbar label did not render");
    expect(label.textContent).toBe("testdata/novel.txt");
  });
});

test("renders pixiv notation after the initial load and a file reload", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = pixivSource;
  await page.viewport(1280, 800);

  const screen = await renderApp();

  await waitFor(() => {
    for (const kind of ["ruby", "bold", "italic", "emphasis"]) {
      expect(screen.container.querySelector(`[data-annotation="${kind}"]`)).not.toBeNull();
    }
    const hiddenText = screen.container.querySelector(".kgv-visually-hidden");
    expect.assert(hiddenText !== null, "accessible viewer text did not render");
    expect(accessibleText(hiddenText).replace(/\n+$/, "")).toBe("漢字太字斜体強調");
  });
  const preview = screen.getByRole("region", { name: "プレビュー" });
  await expect.element(preview).not.toHaveTextContent("[[rb:");

  novelSource.current = "[b:再読込]";
  expect.assert(FakeEventSource.latest !== undefined, "event source did not initialize");

  FakeEventSource.latest.emit("file-changed", JSON.stringify({ id: "novel" }));

  await waitFor(() => {
    expect(screen.container.querySelectorAll('[data-annotation="bold"]')).toHaveLength(3);
    const hiddenText = screen.container.querySelector(".kgv-visually-hidden");
    expect.assert(hiddenText !== null, "accessible viewer text did not render after reload");
    expect(accessibleText(hiddenText).replace(/\n+$/, "")).toBe("再読込");
  });
  await expect.element(preview).not.toHaveTextContent("[b:");
});

test("toggles the decorative grid without changing composition settings", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = "あいう";
  await page.viewport(1280, 800);
  const screen = await renderApp();

  await waitFor(() => {
    expect(screen.container.querySelectorAll(".kgv-rule-cell").length).toBeGreaterThan(0);
  });
  await screen.getByRole("checkbox", { name: "マス目" }).click();

  await waitFor(() => {
    expect(screen.container.querySelectorAll(".kgv-rule-cell")).toHaveLength(0);
  });
  expect(JSON.parse(localStorage.getItem("kg.manuscript.preferences.v7") ?? "null")).toMatchObject({
    version: 7,
    showGrid: false,
    composition: { flow: { lineLengthEm: 27 } },
  });
});

test("switches the persisted notation parser without auto-detecting source", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = kakuyomuSource;
  await page.viewport(1280, 800);
  const screen = await renderApp();

  await waitFor(() => {
    expect(screen.container.querySelector(".kgv-viewer")).not.toBeNull();
    expect(screen.container.querySelectorAll("[data-annotation]")).toHaveLength(0);
  });

  await screen.getByRole("combobox", { name: "記法" }).selectOptions("kakuyomu");

  await waitFor(() => {
    expect(screen.container.querySelectorAll('[data-annotation="ruby"]')).toHaveLength(1);
  });
  expect(JSON.parse(localStorage.getItem("kg.manuscript.preferences.v7") ?? "null")).toMatchObject({
    version: 7,
    notation: "kakuyomu",
  });
});

test("shows fixed A5 dimensions and restores them after editing another paper format", async ({
  renderApp,
}) => {
  await page.viewport(1280, 900);
  const screen = await renderApp();
  await screen.getByText("組版の詳細", { exact: true }).click();
  const settings = screen.getByRole("complementary");

  await expect
    .element(settings.getByText("27字×23行×2段、文字サイズ12.7Q", { exact: true }))
    .toBeVisible();
  await expect
    .element(settings.getByRole("spinbutton", { name: "1行の字数" }))
    .not.toBeInTheDocument();

  await settings.getByRole("combobox", { name: "用紙" }).selectOptions("a4");
  await settings.getByRole("spinbutton", { name: "1行の字数" }).fill("30");
  await settings.getByRole("spinbutton", { name: "文字サイズ（Q）" }).fill("13");

  await settings.getByRole("combobox", { name: "用紙" }).selectOptions("a5");

  await expect
    .element(settings.getByText("27字×23行×2段、文字サイズ12.7Q", { exact: true }))
    .toBeVisible();
  const saved = JSON.parse(localStorage.getItem("kg.manuscript.preferences.v7") ?? "null");
  expect(saved).toMatchObject({
    composition: {
      flow: { lineLengthEm: 27, linesPerStage: 23, stagesPerPage: 2 },
      appearance: { paperSize: "a5", fontSizeQ: 12.7 },
      page: {
        topMm: 16.55,
        bottomMm: 12,
        innerMm: 21.825,
        outerMm: 13,
        stageGapMm: 10,
        lineGapMm: 1.825,
      },
    },
  });
});

test("keeps the characters and lines when the margins change, unless asked to fill them", async ({
  renderApp,
}) => {
  await page.viewport(1280, 900);
  const screen = await renderApp();
  await screen.getByText("組版の詳細", { exact: true }).click();
  const settings = screen.getByRole("complementary");
  const saved = () =>
    JSON.parse(localStorage.getItem("kg.manuscript.preferences.v7") ?? "null") as unknown;

  await settings.getByRole("combobox", { name: "塗り足し" }).selectOptions("3mm");
  await settings.getByRole("combobox", { name: "余白" }).selectOptions("指定する");
  await settings.getByRole("spinbutton", { name: "天（mm）" }).fill("10");
  await settings.getByRole("spinbutton", { name: "地（mm）" }).fill("10");
  await settings.getByRole("spinbutton", { name: "ノド（mm）" }).fill("15");
  await settings.getByRole("spinbutton", { name: "小口（mm）" }).fill("10");

  await expect.element(settings.getByRole("spinbutton", { name: "小口（mm）" })).toHaveValue(10);
  await expect.element(settings.getByText(/^実際/)).not.toBeInTheDocument();
  expect(saved()).toMatchObject({
    bleedMm: 3,
    composition: {
      flow: { lineLengthEm: 27, linesPerStage: 23, stagesPerPage: 2 },
      page: { topMm: 10, bottomMm: 10, innerMm: 15, outerMm: 10 },
    },
  });

  await settings.getByRole("spinbutton", { name: "段間（mm）" }).fill("10");

  await expect.element(settings.getByText("実際 18.55")).toBeVisible();

  await settings.getByRole("spinbutton", { name: "行送り（Q）" }).fill("21");
  await settings.getByRole("spinbutton", { name: "文字サイズ（Q）" }).fill("12");

  await expect.element(settings.getByRole("spinbutton", { name: "行送り（Q）" })).toHaveValue(21);
  expect(saved()).toMatchObject({
    spacing: { linePitchQ: 21 },
    composition: { appearance: { fontSizeQ: 12 }, page: { lineGapMm: 2.25 } },
  });

  await settings.getByRole("spinbutton", { name: "文字サイズ（Q）" }).fill("12.7");
  await settings.getByRole("spinbutton", { name: "行送り（Q）" }).fill("");
  await settings.getByRole("spinbutton", { name: "ノド（mm）" }).fill("60");

  await expect.element(screen.getByText(/横に30mm足りません/)).toBeVisible();
  expect(saved()).toMatchObject({ spacing: { innerMm: 15, stageGapMm: 10 } });

  await settings.getByRole("spinbutton", { name: "ノド（mm）" }).fill("15");
  await settings.getByRole("button", { name: "字数と行数を余白に合わせる" }).click();

  await expect.element(settings.getByRole("spinbutton", { name: "1段の行数" })).toHaveValue(24);
  expect(saved()).toMatchObject({ composition: { flow: { lineLengthEm: 28, linesPerStage: 24 } } });

  await settings.getByRole("combobox", { name: "余白" }).selectOptions("標準");

  await expect
    .element(settings.getByText("27字×23行×2段、文字サイズ12.7Q", { exact: true }))
    .toBeVisible();
  expect(saved()).toMatchObject({ spacing: null, bleedMm: 3 });
});

test.for(["a4", "jis-b5"])(
  "starts custom margins from the standard ones of %s",
  async (paper, { renderApp }) => {
    await page.viewport(1280, 900);
    const screen = await renderApp();
    await screen.getByText("組版の詳細", { exact: true }).click();
    const settings = screen.getByRole("complementary");
    await settings.getByRole("combobox", { name: "用紙" }).selectOptions(paper);

    await settings.getByRole("combobox", { name: "余白" }).selectOptions("指定する");

    await expect.element(settings.getByRole("spinbutton", { name: "天（mm）" })).toBeVisible();
    await expect.element(settings.getByRole("alert")).not.toBeInTheDocument();
  },
);

test("tells why the margins cannot be filled", async ({ renderApp }) => {
  await page.viewport(1280, 900);
  const screen = await renderApp();
  await screen.getByText("組版の詳細", { exact: true }).click();
  const settings = screen.getByRole("complementary");
  await settings.getByRole("spinbutton", { name: "段先頭" }).fill("22");
  await settings.getByRole("combobox", { name: "余白" }).selectOptions("指定する");
  await settings.getByRole("spinbutton", { name: "ノド（mm）" }).fill("25");
  await settings.getByRole("spinbutton", { name: "小口（mm）" }).fill("10");

  await settings.getByRole("button", { name: "字数と行数を余白に合わせる" }).click();

  await expect.element(settings.getByRole("alert")).toBeVisible();

  await settings.getByRole("spinbutton", { name: "段先頭" }).fill("0");

  await expect.element(settings.getByRole("alert")).not.toBeInTheDocument();
});

test("lets a user correct an oversized format without saving invalid settings", async ({
  renderApp,
}) => {
  await page.viewport(1280, 900);
  const screen = await renderApp();
  await expect.element(screen.getByRole("combobox", { name: "用紙" })).toBeVisible();

  await screen.getByRole("combobox", { name: "用紙" }).selectOptions("shinsho");

  await expect.element(screen.getByRole("alert")).toBeVisible();
  await screen.getByRole("spinbutton", { name: "1行の字数" }).fill("20");
  await screen.getByRole("spinbutton", { name: "1段の行数" }).fill("20");

  await expect.poll(() => screen.container.querySelector('[role="alert"]')).toBeNull();
  expect(JSON.parse(localStorage.getItem("kg.manuscript.preferences.v7") ?? "null")).toMatchObject({
    composition: {
      appearance: { paperSize: "shinsho" },
      flow: { lineLengthEm: 20, linesPerStage: 20 },
    },
  });
});

test("selects the fixed A6 composition from the paper control", async ({ renderApp }) => {
  await page.viewport(1280, 900);
  const screen = await renderApp();
  await screen.getByText("組版の詳細", { exact: true }).click();
  const settings = screen.getByRole("complementary");

  await settings.getByRole("combobox", { name: "用紙" }).selectOptions("a6");

  await expect
    .element(settings.getByText("41字×17行×1段、文字サイズ12Q", { exact: true }))
    .toBeVisible();
  await expect.element(settings.getByText("行送り19Q、段間0mm", { exact: true })).toBeVisible();
  await expect
    .element(settings.getByRole("spinbutton", { name: "1行の字数" }))
    .not.toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem("kg.manuscript.preferences.v7") ?? "null")).toMatchObject({
    composition: {
      flow: { lineLengthEm: 41, linesPerStage: 17, stagesPerPage: 1 },
      appearance: { paperSize: "a6", fontSizeQ: 12 },
      page: {
        lineGapMm: 1.75,
        stageGapMm: 0,
        topMm: 12.5,
        bottomMm: 12.5,
        innerMm: 16,
        outerMm: 10,
      },
    },
  });
});

test("waits for the bundled font and composes the latest source with its real metrics", async ({
  fontRequest,
  novelSource,
  renderApp,
}) => {
  let release = () => {};
  fontRequest.gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const screen = await renderApp();

  await expect.element(screen.getByText("書体を読み込んでいます…", { exact: true })).toBeVisible();
  expect(screen.container.querySelector(".kgv-viewer")).toBeNull();
  novelSource.current = "あofficeい";
  expect.assert(FakeEventSource.latest !== undefined);
  FakeEventSource.latest.emit("file-changed", JSON.stringify({ id: "novel" }));
  release();
  await waitFor(() => {
    const glyph = screen.container.querySelector<HTMLElement>(".kgv-glyph-sideways");
    expect.assert(glyph !== null);
    expect(glyph.textContent).toBe("office");
    expect(getComputedStyle(glyph).fontFamily).toContain("KGRinMincho100");
    const fontPx = Number.parseFloat(getComputedStyle(glyph).fontSize);
    expect(Math.abs(glyph.getBoundingClientRect().height / fontPx - 2482 / 1024)).toBeLessThan(
      0.02,
    );
  });
});

test("retries font loading after a failed request without showing a mismatched preview", async ({
  fontRequest,
  renderApp,
}) => {
  fontRequest.failure = true;

  const screen = await renderApp();

  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("書体を読み込めませんでした。再試行");
  expect(screen.container.querySelector(".kgv-viewer")).toBeNull();
  fontRequest.failure = false;
  await screen.getByRole("button", { name: "再試行" }).click();
  await waitFor(() => {
    expect(screen.container.querySelector('[data-typography="mincho"]')).not.toBeNull();
  });
});

test("restores the saved page after the font loads on retry", async ({
  fontRequest,
  novelSource,
  renderApp,
}) => {
  novelSource.current = "あ".repeat(27 * 23 * 2 * 2 + 1);
  sessionStorage.setItem("kg.app.page.v1:testdata/novel.txt", "1");
  fontRequest.failure = true;
  await page.viewport(1280, 800);
  const screen = await renderApp();
  await expect.element(screen.getByRole("button", { name: "再試行" })).toBeVisible();
  fontRequest.failure = false;

  await screen.getByRole("button", { name: "再試行" }).click();

  await waitFor(() => {
    const viewport = screen.container.querySelector(".kgv-viewport");
    const target = screen.container.querySelectorAll(".kgv-page")[1];
    expect.assert(viewport !== null, "viewer did not render");
    expect.assert(target !== undefined, "second page did not render");
    const offset = target.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    expect(Math.abs(offset)).toBeLessThan(2);
  });
});

test("combines kana with dakuten only in the typefaces that need it", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = "あ゛ん゛";
  const screen = await renderApp();
  await expect.element(screen.getByRole("combobox", { name: "書体" })).toBeVisible();
  await waitFor(() => {
    expect(screen.container.querySelector('[data-typography="mincho"]')).not.toBeNull();
  });
  expect(
    [...screen.container.querySelectorAll(".kgv-glyph")].map((glyph) => glyph.textContent),
  ).toEqual(["あ゙", "ん゙"]);

  await screen.getByRole("combobox", { name: "書体" }).selectOptions("genei-koburi");

  await waitFor(() => {
    expect(screen.container.querySelector('[data-typography="genei-koburi"]')).not.toBeNull();
  });
  expect(
    [...screen.container.querySelectorAll(".kgv-glyph")].map((glyph) => glyph.textContent),
  ).toEqual(["あ", "゛", "ん", "゛"]);
  await screen.getByRole("combobox", { name: "書体" }).selectOptions("mincho");
  await waitFor(() => {
    expect(screen.container.querySelector('[data-typography="mincho"]')).not.toBeNull();
  });
  expect(
    [...screen.container.querySelectorAll(".kgv-glyph")].map((glyph) => glyph.textContent),
  ).toEqual(["あ゙", "ん゙"]);
});

test("keeps the previous preview while another font loads", async ({
  renderApp,
  gateRequest,
  watchLoadingText,
}) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();
  const preview = screen.getByRole("main");
  const exportButton = screen.getByRole("button", { name: "PNGをZIPで書き出す" }).first();
  await waitFor(() => {
    expect(screen.container.querySelector('[data-typography="mincho"]')).not.toBeNull();
  });
  await expect.element(exportButton).toBeEnabled();
  const release = gateRequest("GenEiKoburiMin6");
  const loadingText = watchLoadingText(screen.container);

  await screen.getByRole("combobox", { name: "書体" }).selectOptions("genei-koburi");

  await expect.element(preview).toHaveAttribute("aria-busy", "true");
  await expect.element(exportButton).toBeDisabled();
  expect(screen.container.querySelector('[data-typography="mincho"]')).not.toBeNull();

  release();

  await waitFor(() => {
    expect(screen.container.querySelector('[data-typography="genei-koburi"]')).not.toBeNull();
  });
  await expect.element(preview).toHaveAttribute("aria-busy", "false");
  await expect.element(exportButton).toBeEnabled();
  expect(loadingText.seen).toBe(false);
});

test("switches back to an already loaded font without showing the loading text", async ({
  renderApp,
  watchLoadingText,
}) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();
  await waitFor(() => {
    expect(screen.container.querySelector('[data-typography="mincho"]')).not.toBeNull();
  });
  await screen.getByRole("combobox", { name: "書体" }).selectOptions("genei-koburi");
  await waitFor(() => {
    expect(screen.container.querySelector('[data-typography="genei-koburi"]')).not.toBeNull();
  });
  const loadingText = watchLoadingText(screen.container);

  await screen.getByRole("combobox", { name: "書体" }).selectOptions("mincho");

  await waitFor(() => {
    expect(screen.container.querySelector('[data-typography="mincho"]')).not.toBeNull();
  });
  expect(loadingText.seen).toBe(false);
});

test("keeps settings available after font loading fails and recovers with another typeface", async ({
  fontRequest,
  renderApp,
}) => {
  fontRequest.failure = true;
  const screen = await renderApp();
  await expect.element(screen.getByRole("alert")).toBeVisible();
  await expect.element(screen.getByRole("combobox", { name: "書体" })).toBeVisible();

  await screen.getByRole("combobox", { name: "書体" }).selectOptions("genei-koburi");

  await waitFor(() => {
    expect(screen.container.querySelector('[data-typography="genei-koburi"]')).not.toBeNull();
  });
  expect(screen.container.querySelector('[role="alert"]')).toBeNull();
  expect(screen.container.querySelectorAll(".kgv-glyph").length).toBeGreaterThan(0);
});

test("switches spread layout and chooses the starting page side", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = "あ".repeat(27 * 23 * 2 + 1);
  await page.viewport(1280, 800);
  const screen = await renderApp();
  await screen.getByText("組版の詳細", { exact: true }).click();
  const toggle = screen.getByRole("checkbox", { name: "見開き表示" });
  const side = screen.getByRole("combobox", { name: "開始ページ" });
  await expect.element(toggle).not.toBeChecked();
  await expect.element(side).toHaveValue("right");
  await vi.waitFor(() => {
    expect(screen.container.querySelectorAll(".kgv-page")).toHaveLength(2);
  });

  await toggle.click();

  await vi.waitFor(() => {
    expect(screen.container.querySelector(".kgv-stack")).toHaveAttribute("data-spread");
    expect(screen.container.querySelector(".kgv-page")).toHaveAttribute("data-page-side", "right");
  });
  await side.selectOptions("left");

  await vi.waitFor(() => {
    expect(screen.container.querySelector(".kgv-page")).toHaveAttribute("data-page-side", "left");
  });
  await screen.unmount();
  const restored = await renderApp();
  await restored.getByText("組版の詳細", { exact: true }).click();

  await expect.element(restored.getByRole("checkbox", { name: "見開き表示" })).toBeChecked();
  await expect.element(restored.getByRole("combobox", { name: "開始ページ" })).toHaveValue("left");
  await vi.waitFor(() => {
    expect(restored.container.querySelector(".kgv-stack")).toHaveAttribute("data-spread");
    expect(restored.container.querySelector(".kgv-page")).toHaveAttribute("data-page-side", "left");
  });
  await restored.getByRole("checkbox", { name: "見開き表示" }).click();

  await vi.waitFor(() => {
    expect(restored.container.querySelector(".kgv-stack")).not.toHaveAttribute("data-spread");
  });
});

test("keeps typesetting details folded and restores the sidebar after hiding it", async ({
  renderApp,
}) => {
  await page.viewport(1440, 900);
  const screen = await renderApp();
  await expect
    .element(screen.getByRole("button", { name: "サイドバー", exact: true }))
    .toBeVisible();
  expect(screen.container.querySelector(".sidebar .settings-section[open]")).toBeNull();
  const preview = screen.container.querySelector<HTMLElement>(".preview");
  expect.assert(preview !== null);
  const initialWidth = preview.clientWidth;

  await screen.getByRole("button", { name: "サイドバー", exact: true }).click();

  await expect
    .element(screen.getByRole("button", { name: "サイドバー", exact: true }))
    .toHaveAttribute("aria-expanded", "false");
  expect(preview.clientWidth).toBeGreaterThan(initialWidth);
  await screen.getByRole("button", { name: "サイドバー", exact: true }).click();
  await expect.element(screen.getByRole("combobox", { name: "用紙" })).toBeVisible();
});

test("switches files with Command K and Ctrl K and restores focus on Escape", async ({
  renderApp,
}) => {
  await page.viewport(1440, 900);
  const screen = await renderApp();
  const search = screen.getByRole("button", { name: "ファイルを検索", exact: true });
  await search.hover();
  await expect.element(page.getByRole("tooltip").getByText(/^(⌘|Ctrl\+)K$/u)).toBeVisible();
  await search.click();
  const input = page.getByRole("combobox", { name: "ファイル名を検索" });
  await input.fill("共有");
  await expect
    .element(page.getByRole("listbox", { name: "ファイルの候補" }).getByRole("option"))
    .toHaveTextContent("共有 原稿.txt");
  await userEvent.keyboard("{Enter}");
  await expect
    .element(screen.getByRole("link", { name: "共有 原稿.txt", exact: true }))
    .toBeVisible();
  await expect
    .poll(() => new URL(window.location.href).searchParams.get("file"))
    .toBe("共有 原稿.txt");

  await userEvent.keyboard("{Meta>}k{/Meta}");
  await input.fill("missing");
  await expect.element(page.getByText("一致するファイルがありません")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(search).toHaveFocus();
  await userEvent.keyboard("{Control>}k{/Control}");
  await input.fill("novel");
  await userEvent.keyboard("{Enter}");
  await expect
    .poll(() => new URL(window.location.href).searchParams.get("file"))
    .toBe("testdata/novel.txt");
});

test("follows the caret with the preview, and stays put while it is in view", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = "一行の本文です。\n".repeat(300);
  await page.viewport(1280, 800);
  const screen = await renderApp();
  await waitFor(() => {
    expect(screen.container.querySelectorAll(".kgv-page").length).toBeGreaterThan(5);
  });
  const viewport = screen.container.querySelector(".kgv-viewport");
  expect.assert(viewport !== null);
  const editor = screen.getByRole("textbox", { name: "原稿本文" });

  const loaded = viewport.scrollTop;
  await editor.click({ position: { x: 100, y: 50 } });
  await userEvent.keyboard("冒頭");
  await waitFor(() => {
    expect(screen.container.querySelector(".kgv-page-text")?.getAttribute("data-text")).toContain(
      "冒頭",
    );
  });
  const atStart = viewport.scrollTop;
  await userEvent.keyboard("{Control>}{End}{/Control}末尾の追記");

  expect(atStart).toBe(loaded);
  await waitFor(() => {
    const last = [...screen.container.querySelectorAll(".kgv-page")].at(-1);
    expect.assert(last !== undefined);
    expect(last.querySelector(".kgv-page-text")?.getAttribute("data-text")).toContain("末尾の追記");
    const { top, bottom } = last.getBoundingClientRect();
    const view = viewport.getBoundingClientRect();
    expect(top).toBeGreaterThanOrEqual(view.top);
    expect(bottom).toBeLessThanOrEqual(view.bottom);
  });
});

test("fits a whole page in the preview pane until the user picks a zoom", async ({ renderApp }) => {
  await page.viewport(1440, 900);
  const screen = await renderApp();
  const fit = screen.getByRole("button", { name: "ページに合わせる", exact: true });
  await expect.element(fit).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => screen.container.querySelector(".kgv-line")).not.toBeNull();
  const viewport = screen.container.querySelector(".kgv-viewer");
  const firstPage = screen.container.querySelector(".kgv-page");
  expect.assert(viewport !== null && firstPage !== null);

  const pane = viewport.getBoundingClientRect();
  const paper = firstPage.getBoundingClientRect();

  expect(paper.width).toBeLessThanOrEqual(pane.width);
  expect(paper.height).toBeLessThanOrEqual(pane.height);
  // 上下の余白を除いて、いっぱいに広げる
  expect(paper.height).toBeGreaterThan(pane.height * 0.85);
});

test("moves from a fitted zoom to the nearest step, and persists manual zoom", async ({
  renderApp,
}) => {
  await page.viewport(1440, 900);
  const screen = await renderApp();
  const zoom = screen.getByRole("main").getByLabelText("現在のズーム");
  const fit = screen.getByRole("button", { name: "ページに合わせる", exact: true });
  await expect.element(fit).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => zoom.element().textContent).toMatch(/^9\d%$/);

  await screen.getByRole("button", { name: "縮小", exact: true }).click();

  await expect.element(zoom).toHaveTextContent("75%");
  await expect.element(fit).toHaveAttribute("aria-pressed", "false");
  await screen.getByRole("button", { name: "縮小", exact: true }).click({ clickCount: 2 });
  await expect.element(zoom).toHaveTextContent("25%");
  await expect.element(screen.getByRole("button", { name: "縮小", exact: true })).toBeDisabled();
  await screen.getByRole("button", { name: "拡大", exact: true }).click({ clickCount: 15 });
  await expect.element(zoom).toHaveTextContent("400%");
  await expect.element(screen.getByRole("button", { name: "拡大", exact: true })).toBeDisabled();
  expect(JSON.parse(localStorage.getItem("kg.manuscript.preferences.v7") ?? "null")).toMatchObject({
    zoom: 400,
    fit: false,
  });
  await fit.click();
  await expect.element(fit).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => zoom.element().textContent).toMatch(/^9\d%$/);
});

test("closes only the file palette when Escape is pressed over the settings dialog", async ({
  renderApp,
}) => {
  await page.viewport(600, 900);
  const screen = await renderApp();
  const settingsButton = screen.getByRole("button", { name: "設定", exact: true });
  await settingsButton.click();
  const settingsDialog = page.getByRole("dialog", { name: "設定" });
  await expect.element(settingsDialog).toBeVisible();
  const closeSettings = settingsDialog.getByRole("button", { name: "設定を閉じる" });
  await expect.element(closeSettings).toHaveFocus();

  await userEvent.keyboard("{Control>}k{/Control}");
  await expect.element(page.getByRole("dialog", { name: "ファイルを開く" })).toBeVisible();
  await userEvent.keyboard("{Escape}");

  await expect.element(settingsDialog).toBeVisible();
  await expect.element(closeSettings).toHaveFocus();
  await closeSettings.click();
  await expect.element(settingsButton).toHaveFocus();
});

test("numbers the pages from the chosen number, or not at all", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = "あ".repeat(27 * 23 * 2 + 1);
  await page.viewport(1280, 800);
  const screen = await renderApp();
  await screen.getByText("組版の詳細", { exact: true }).click();
  const numbers = () =>
    [...screen.container.querySelectorAll<HTMLElement>(".kgv-folio")].map(
      ({ dataset }) => dataset["text"],
    );
  await vi.waitFor(() => {
    expect(numbers()).toEqual(["1", "2"]);
  });
  const start = screen.getByRole("spinbutton", { name: "ノンブルの開始番号" });

  await userEvent.tripleClick(start);
  await userEvent.keyboard("15");

  await vi.waitFor(() => {
    expect(numbers()).toEqual(["15", "16"]);
  });
  await userEvent.clear(start);
  await userEvent.tab();
  await expect.element(start).toHaveValue(15);
  await screen.getByRole("checkbox", { name: "ノンブル" }).click();
  await vi.waitFor(() => {
    expect(numbers()).toEqual([]);
  });
  await expect.element(start).not.toBeInTheDocument();
});

test("downloads BMP files when the format is chosen", async ({ renderApp }) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();
  let archive: Blob | undefined;
  const createObjectURL = URL.createObjectURL.bind(URL);
  const urlSpy = vi.spyOn(URL, "createObjectURL").mockImplementation((value) => {
    if (value instanceof Blob && value.type === "application/zip") archive = value;
    return createObjectURL(value);
  });
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    await screen.getByText("組版の詳細", { exact: true }).click();
    await screen.getByRole("combobox", { name: "画像の形式" }).selectOptions("bmp");

    await screen.getByRole("button", { name: "BMPをZIPで書き出す" }).first().click();

    await vi.waitFor(
      () => {
        expect(archive).toBeDefined();
      },
      { timeout: 60000, interval: 200 },
    );
    expect.assert(archive !== undefined);
    const { unzipSync } = await import("fflate");
    const first = unzipSync(new Uint8Array(await archive.arrayBuffer()))["001.bmp"];
    expect.assert(first !== undefined);
    expect(new TextDecoder().decode(first.subarray(0, 2))).toBe("BM");
  } finally {
    clickSpy.mockRestore();
    urlSpy.mockRestore();
  }
}, 70000);

test("downloads all pages as 600 dpi monochrome PNG files", async ({ novelSource, renderApp }) => {
  novelSource.current = "漢字《かんじ》12".repeat(400);
  await page.viewport(1280, 800);
  const screen = await renderApp();
  await waitFor(() => {
    expect(screen.container.querySelectorAll(".kgv-page").length).toBeGreaterThan(1);
  });
  const pageCount = screen.container.querySelectorAll(".kgv-page").length;
  let archive: Blob | undefined;
  const createObjectURL = URL.createObjectURL.bind(URL);
  const urlSpy = vi.spyOn(URL, "createObjectURL").mockImplementation((value) => {
    if (value instanceof Blob && value.type === "application/zip") archive = value;
    return createObjectURL(value);
  });
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    await screen.getByRole("button", { name: "PNGをZIPで書き出す" }).first().click();
    await vi.waitFor(
      () => {
        expect(archive).toBeDefined();
      },
      { timeout: 120000, interval: 200 },
    );
    expect.assert(archive !== undefined);
    const { unzipSync, unzlibSync } = await import("fflate");
    const entries = unzipSync(new Uint8Array(await archive.arrayBuffer()));
    expect(Object.keys(entries)).toEqual(
      Array.from({ length: pageCount }, (_, index) => `${String(index + 1).padStart(3, "0")}.png`),
    );
    const first = entries["001.png"];
    expect.assert(first !== undefined);
    const view = new DataView(first.buffer, first.byteOffset, first.byteLength);
    expect(view.getUint32(16)).toBe(Math.round((148 * 600) / 25.4));
    expect(view.getUint32(20)).toBe(Math.round((210 * 600) / 25.4));
    expect(first[24]).toBe(1);
    const imageData = unzlibSync(first.subarray(62, 62 + view.getUint32(54)));
    expect(imageData.filter((byte) => byte !== 255).length).toBeGreaterThan(
      view.getUint32(20) + 1000,
    );
  } finally {
    clickSpy.mockRestore();
    urlSpy.mockRestore();
  }
}, 130000);

test("downloads a PDF at the finished size, with a bleed only when it is chosen", async ({
  renderApp,
}) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();
  const downloads: Array<Readonly<{ name: string; file: Blob }>> = [];
  const files = new Map<string, Blob>();
  const createObjectURL = URL.createObjectURL.bind(URL);
  const urlSpy = vi.spyOn(URL, "createObjectURL").mockImplementation((value) => {
    const url = createObjectURL(value);
    if (value instanceof Blob) files.set(url, value);
    return url;
  });
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const file = files.get(this.href);
    if (file !== undefined) downloads.push({ name: this.download, file });
  });
  const mediaBox = async (index: number) => {
    const text = await downloads[index]?.file.text();
    return /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/
      .exec(text ?? "")
      ?.slice(1)
      .map((edge) => Math.round((Number(edge) * 25.4) / 72));
  };
  const button = screen.getByRole("button", { name: "印刷用のPDFを書き出す" });
  try {
    await expect.element(button).toBeEnabled();

    await button.click();
    await waitFor(() => {
      expect(downloads).toHaveLength(1);
    });
    await screen.getByText("組版の詳細", { exact: true }).click();
    await screen.getByRole("combobox", { name: "塗り足し" }).selectOptions("3mm");
    await expect.element(button).toBeEnabled();
    await button.click();
    await waitFor(() => {
      expect(downloads).toHaveLength(2);
    });

    expect(downloads.map(({ name }) => name)).toEqual(["novel.pdf", "novel.pdf"]);
    expect(await mediaBox(0)).toEqual([148, 210]);
    expect(await mediaBox(1)).toEqual([154, 216]);
  } finally {
    clickSpy.mockRestore();
    urlSpy.mockRestore();
  }
});

test("names the characters that keep the manuscript from becoming a PDF", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = "猫🐈と犬。";
  await page.viewport(1280, 800);
  const screen = await renderApp();
  const button = screen.getByRole("button", { name: "印刷用のPDFを書き出す" });
  await expect.element(button).toBeEnabled();

  await button.click();

  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent(
      "PDF を書き出せませんでした: 選んだ書体に無い字があります。「🐈」（1ページ）",
    );
});

test("exports the PDF from the settings sheet of the compact layout", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = "猫🐈と犬。";
  await page.viewport(390, 800);
  const screen = await renderApp();
  await screen.getByRole("button", { name: "設定" }).click();
  const sheet = page.getByRole("dialog", { name: "設定" });
  const button = sheet.getByRole("button", { name: "印刷用のPDFを書き出す" });
  await expect.element(button).toBeEnabled();

  await button.click();

  await expect.element(sheet).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent(
      "PDF を書き出せませんでした: 選んだ書体に無い字があります。「🐈」（1ページ）",
    );
});

test("restores the export action and reports an image generation failure", async ({
  renderApp,
}) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();
  const exportButton = screen.getByRole("button", { name: "PNGをZIPで書き出す" }).first();
  await expect.element(exportButton).toBeEnabled();
  let fail: () => void = () => {};
  const failing = new Promise<void>((resolve) => {
    fail = resolve;
  });
  // 書き出しの処理は遅れて読み込まれるので、待つ側がいない Promise を reject しないよう、中で投げる
  // eslint-disable-next-line require-yield
  vi.mocked(exportPageImages).mockImplementationOnce(async function* () {
    await failing;
    throw new Error("画像の生成に失敗しました");
  });

  await exportButton.click();
  await expect.element(exportButton).toBeDisabled();
  fail();

  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("PNG を書き出せませんでした: 画像の生成に失敗しました");
  await expect.element(exportButton).toBeEnabled();
});

test("does not download an export after the app unmounts", async ({ renderApp }) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();
  const exportButton = screen.getByRole("button", { name: "PNGをZIPで書き出す" }).first();
  await expect.element(exportButton).toBeEnabled();
  let resolve: (image: PageImage) => void = () => {};
  const image = new Promise<PageImage>((done) => {
    resolve = done;
  });
  vi.mocked(exportPageImages).mockClear();
  vi.mocked(exportPageImages).mockImplementationOnce(async function* () {
    yield await image;
  });
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    await exportButton.click();
    await waitFor(() => {
      expect(exportPageImages).toHaveBeenCalled();
    });

    await screen.unmount();
    resolve({ index: 0, bytes: new Uint8Array() });
    await new Promise((done) => {
      setTimeout(done, 0);
    });

    expect(download).not.toHaveBeenCalled();
  } finally {
    download.mockRestore();
  }
});

test("shows a failure panel when the worker cannot be loaded", async ({ renderApp }) => {
  await page.viewport(1280, 800);
  const RealWorker = Worker;
  vi.stubGlobal(
    "Worker",
    class extends RealWorker {
      constructor() {
        super("/kg-missing.worker.js", { type: "module" });
      }
    },
  );

  try {
    const screen = await renderApp();

    await expect
      .element(screen.getByRole("alert").filter({ hasText: "組版ワーカーが失敗しました" }))
      .toBeVisible();
    expect(screen.container.querySelector(".kgv-viewport")).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("keeps the viewer and offers a retry when the worker dies after a successful composition", async ({
  novelSource,
  renderApp,
}) => {
  await page.viewport(1280, 800);
  const RealWorker = Worker;
  const workers: Worker[] = [];
  vi.stubGlobal(
    "Worker",
    class extends RealWorker {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        // 最初の Worker だけを動かし、作り直した Worker は読み込みに失敗させる
        if (workers.length === 0) super(...args);
        else super("/kg-missing.worker.js", { type: "module" });
        workers.push(this);
      }
    },
  );

  try {
    const screen = await renderApp();
    await waitFor(() => {
      expect(screen.container.querySelector(".kgv-viewport")).not.toBeNull();
    });
    workers[0]?.dispatchEvent(new ErrorEvent("error", { message: "boom" }));
    novelSource.current = "あいう";
    expect.assert(FakeEventSource.latest !== undefined);
    FakeEventSource.latest.emit("file-changed", JSON.stringify({ id: "novel" }));

    await expect
      .element(screen.getByRole("alert").filter({ hasText: "組版ワーカーが失敗しました" }))
      .toBeVisible();
    expect(screen.container.querySelector(".kgv-viewport")).not.toBeNull();
    await expect.element(screen.getByRole("button", { name: "再試行" }).first()).toBeVisible();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("disables the export while the viewer keeps another file's result after a worker failure", async ({
  renderApp,
}) => {
  await page.viewport(1280, 800);
  const RealWorker = Worker;
  const workers: Worker[] = [];
  vi.stubGlobal(
    "Worker",
    class extends RealWorker {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        if (workers.length === 0) super(...args);
        else super("/kg-missing.worker.js", { type: "module" });
        workers.push(this);
      }
    },
  );

  try {
    const screen = await renderApp();
    const exportButton = screen.getByRole("button", { name: "PNGをZIPで書き出す" }).first();
    await expect.element(exportButton).toBeEnabled();
    workers[0]?.dispatchEvent(new ErrorEvent("error", { message: "boom" }));

    await screen
      .getByRole("complementary", { name: "ワークスペース" })
      .getByRole("link", { name: "共有 原稿.txt", exact: true })
      .click();

    await expect
      .element(screen.getByRole("alert").filter({ hasText: "組版ワーカーが失敗しました" }))
      .toBeVisible();
    expect(screen.container.querySelector(".toolbar-label")).toHaveTextContent("共有 原稿.txt");
    expect(screen.container.querySelector(".kgv-viewport")).not.toBeNull();
    await expect.element(exportButton).toBeDisabled();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("disables the export while the viewer keeps a result made with other settings after a worker failure", async ({
  renderApp,
}) => {
  await page.viewport(1280, 800);
  const RealWorker = Worker;
  const workers: Worker[] = [];
  vi.stubGlobal(
    "Worker",
    class extends RealWorker {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        if (workers.length === 0) super(...args);
        else super("/kg-missing.worker.js", { type: "module" });
        workers.push(this);
      }
    },
  );

  try {
    const screen = await renderApp();
    const exportButton = screen.getByRole("button", { name: "PNGをZIPで書き出す" }).first();
    await expect.element(exportButton).toBeEnabled();
    workers[0]?.dispatchEvent(new ErrorEvent("error", { message: "boom" }));

    await screen.getByRole("combobox", { name: "用紙" }).selectOptions("a4");

    await expect
      .element(screen.getByRole("alert").filter({ hasText: "組版ワーカーが失敗しました" }))
      .toBeVisible();
    expect(screen.container.querySelector(".kgv-viewport")).not.toBeNull();
    await expect.element(exportButton).toBeDisabled();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("saves what is written in the editor and shows it in the preview", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = "一行目";
  await page.viewport(1280, 800);
  const screen = await renderApp();
  const editor = screen.getByRole("textbox", { name: "原稿本文" });

  await editor.click();
  await userEvent.keyboard("{Control>}{End}{/Control}の続き");

  await waitFor(() => {
    expect(novelSource.current).toBe("一行目の続き");
    const text = screen.container.querySelector(".kgv-visually-hidden");
    expect.assert(text !== null);
    expect(accessibleText(text).trim()).toBe("一行目の続き");
  });
  await expect.element(screen.getByText("保存済み").first()).toBeVisible();
});

test("brings an external change into the editor without moving the caret", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = "一行目\n二行目\n三行目";
  await page.viewport(1280, 800);
  const screen = await renderApp();
  const editor = screen.getByRole("textbox", { name: "原稿本文" });
  await editor.click();
  await userEvent.keyboard("{Control>}{End}{/Control}");
  novelSource.current = "一行目を外部で直した\n二行目\n三行目";
  expect.assert(FakeEventSource.latest !== undefined);

  FakeEventSource.latest.emit("file-changed", JSON.stringify({ id: "novel" }));

  await expect.element(editor).toHaveTextContent("一行目を外部で直した二行目三行目");
  await userEvent.keyboard("の続き");
  await waitFor(() => {
    expect(novelSource.current).toBe("一行目を外部で直した\n二行目\n三行目の続き");
  });
});

test("asks which text to keep when the file changed under an unsaved edit", async ({
  novelSource,
  renderApp,
}) => {
  novelSource.current = "もとの文";
  await page.viewport(1280, 800);
  const screen = await renderApp();
  const editor = screen.getByRole("textbox", { name: "原稿本文" });
  await editor.click();
  await userEvent.keyboard("{Control>}{End}{/Control}と画面の編集");
  novelSource.current = "外部の文";

  const notice = screen.getByRole("alert").filter({ hasText: "どちらを残しますか" });
  await expect.element(notice).toBeVisible();
  expect(novelSource.current).toBe("外部の文");
  await notice.getByRole("button", { name: "ほかのアプリの変更を残す" }).click();

  await expect.element(editor).toHaveTextContent("外部の文");
  await expect.element(notice).not.toBeInTheDocument();
});

test("selects the text of a diagnostic in the editor", async ({ renderApp }) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();
  await screen.getByRole("button", { name: "指摘 4件" }).click();

  await screen
    .getByRole("complementary", { name: "指摘" })
    .getByRole("button", { name: /行.*列の本文へ移動/ })
    .nth(3)
    .click();

  await waitFor(() => {
    expect(window.getSelection()?.toString()).toBe("2026");
  });
});

test("hides the editor and remembers the choice", async ({ renderApp }) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();
  const editor = screen.getByRole("textbox", { name: "原稿本文" });
  await expect.element(editor).toBeVisible();

  await screen.getByRole("button", { name: "編集", exact: true }).click();

  await expect.element(editor).not.toBeInTheDocument();
  await expect.element(screen.getByRole("region", { name: "プレビュー" })).toBeVisible();
  expect(JSON.parse(localStorage.getItem("kg.manuscript.preferences.v7") ?? "null")).toMatchObject({
    editor: false,
  });
});

test("switches between the editor and the preview on a compact screen", async ({ renderApp }) => {
  await page.viewport(600, 900);
  const screen = await renderApp();
  const editorPane = screen.getByRole("region", { name: "編集" });
  const previewPane = screen.getByRole("region", { name: "プレビュー" });
  await expect.element(editorPane).toBeVisible();
  await expect.element(previewPane).not.toBeInTheDocument();

  await screen.getByRole("button", { name: "プレビューを表示" }).click();

  await expect.element(previewPane).toBeVisible();
  await expect.element(editorPane).not.toBeInTheDocument();
});

test("starts the first manuscript from an empty folder", async ({ api, renderApp }) => {
  api.files = [];
  await page.viewport(1280, 800);
  const screen = await renderApp();

  await screen.getByRole("button", { name: "原稿を作成" }).click();
  const name = screen.getByRole("textbox", { name: "名前" });
  await expect.element(name).toHaveValue("第1話");
  await userEvent.keyboard("{Enter}");

  const editor = screen.getByRole("textbox", { name: "原稿本文" });
  await expect.element(editor).toHaveFocus();
  await expect.element(name).not.toBeInTheDocument();
  expect(decodeURIComponent(window.location.search)).toBe("?file=testdata/第1話.txt");
});

test("opens the editor for a new manuscript even while it is hidden", async ({ renderApp }) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();
  await screen.getByRole("button", { name: "編集", exact: true }).click();

  await screen.getByRole("button", { name: "新しい原稿", exact: true }).click();
  await screen.getByRole("textbox", { name: "名前" }).fill("続き");
  await screen.getByRole("button", { name: "原稿を作成" }).click();

  await expect.element(screen.getByRole("textbox", { name: "原稿本文" })).toHaveFocus();
});

test("keeps the name dialog open and explains why a name is refused", async ({ renderApp }) => {
  await page.viewport(1280, 800);
  const screen = await renderApp();

  await screen.getByRole("button", { name: "新しい原稿", exact: true }).click();
  const name = screen.getByRole("textbox", { name: "名前" });
  await name.fill("novel");
  await userEvent.keyboard("{Enter}");

  await expect.element(screen.getByText("同じ名前のファイルがあります。")).toBeVisible();
  await expect.element(name).toHaveValue("novel");
  await screen.getByRole("button", { name: "キャンセル" }).click();
  await screen.getByRole("button", { name: "新しい原稿", exact: true }).click();
  await expect.element(name).toBeVisible();
  await expect.element(screen.getByText("同じ名前のファイルがあります。")).not.toBeInTheDocument();
});

test("renames the open manuscript after saving it, and stays on it", async ({
  api,
  novelSource,
  renderApp,
}) => {
  novelSource.current = "一行目";
  await page.viewport(1280, 800);
  const screen = await renderApp();
  await screen.getByRole("textbox", { name: "原稿本文" }).click();
  await userEvent.keyboard("{Control>}{End}{/Control}の続き");

  await screen.getByRole("button", { name: "testdata/novel.txt", exact: true }).click();
  const name = screen.getByRole("textbox", { name: "名前" });
  await expect.element(name).toHaveValue("novel");
  await name.fill("第1話");
  await userEvent.keyboard("{Enter}");

  await expect
    .element(screen.getByRole("button", { name: "testdata/第1話.txt", exact: true }))
    .toBeVisible();
  await expect.element(name).not.toBeInTheDocument();
  expect(novelSource.current).toBe("一行目の続き");
  expect(api.files.map(({ path }) => path)).toEqual(["testdata/第1話.txt", "共有 原稿.txt"]);
  expect(new URLSearchParams(window.location.search).get("file")).toBe("testdata/第1話.txt");
});

test("fixes every fixable diagnostic at once, saves the text, and undoes it in one step", async ({
  novelSource,
  renderApp,
}) => {
  const original = "　そう...ですか\n「またか。」\n本文は2026年";
  novelSource.current = original;
  const screen = await renderApp();
  await screen.getByRole("button", { name: "指摘 4件" }).first().click();

  await screen.getByRole("button", { name: "2件をまとめて直す" }).click();

  await waitFor(() => {
    expect(novelSource.current).toBe("　そう……ですか\n「またか」\n本文は2026年");
  });
  await expect.element(screen.getByRole("button", { name: "指摘 2件" }).first()).toBeVisible();
  await userEvent.keyboard("{Control>}z{/Control}");
  await waitFor(() => {
    expect(novelSource.current).toBe(original);
  });
});

test("turns a proofreading rule off, sets its option, and remembers both", async ({
  novelSource,
  renderApp,
}) => {
  await page.viewport(1280, 800);
  novelSource.current = "　2026年――そして";
  const screen = await renderApp();
  await expect.element(screen.getByRole("button", { name: "指摘 1件" }).first()).toBeVisible();
  await screen.getByText("校正のルール").click();

  await screen.getByLabelText("アラビア数字の桁数を抑える").click();
  await expect.element(screen.getByRole("button", { name: "指摘 0件" }).first()).toBeVisible();
  await screen.getByRole("combobox", { name: "使う文字" }).selectOptions("—");
  await expect.element(screen.getByRole("button", { name: "指摘 1件" }).first()).toBeVisible();

  expect(loadManuscriptPreferences().rules).toEqual({
    "kg/max-arabic-numeral-digits": "off",
    "kg/dash": ["error", { preferred: "—" }],
  });
});
