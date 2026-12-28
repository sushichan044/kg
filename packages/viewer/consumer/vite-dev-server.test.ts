import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import react from "@vitejs/plugin-react";
import { chromium } from "playwright";
import * as v from "valibot";
import { createServer } from "vite-plus";
import type { ViteDevServer } from "vite-plus";
import { expect, test as base } from "vite-plus/test";

const viewerRoot = path.join(import.meta.dirname, "..");
const coreRoot = path.join(viewerRoot, "../core");

const PackageManifest = v.object({ dependencies: v.record(v.string(), v.string()) });

// 音節で分かれる英単語が行末に来る原稿
const SOURCE =
  "彼女はその夜に届いた長い手紙のなかで、たしかにinternationalという語を二度も使っていた。";

const APP_FILES = {
  "index.html": `<!doctype html><div id="root"></div><script type="module" src="/main.js"></script>`,
  "kg.worker.js": `import "@sushichan044/kg-viewer/worker";`,
  "main.js": `
    import { NovelCompositionSettings } from "@sushichan044/kg-core";
    import { NovelViewer, useManuscript } from "@sushichan044/kg-viewer";
    import { exportPageImages, exportPdf } from "@sushichan044/kg-viewer/export";
    import { ExportDialog, ExportSettings } from "@sushichan044/kg-viewer/export-dialog";
    import { createElement, Fragment, useState } from "react";
    import { createRoot } from "react-dom/client";
    import "@sushichan044/kg-viewer/styles.css";

    const createWorker = () =>
      new Worker(new URL("./kg.worker.js", import.meta.url), { type: "module" });

    function Preview() {
      const [exported, setExported] = useState("");
      const [open, setOpen] = useState(false);
      const { output } = useManuscript({
        source: ${JSON.stringify(SOURCE)},
        notation: "kakuyomu",
        settings: NovelCompositionSettings.defaults,
        worker: createWorker,
      });
      if (output === null) return null;
      const { composed, typography, diagnostics } = output;
      const exportFirstPage = async () => {
        try {
          for await (const { bytes } of exportPageImages({ composed, typography, pages: [0] }))
            setExported(new TextDecoder().decode(bytes.subarray(1, 4)));
          const pdf = await exportPdf({ composed, typography, title: "sample" });
          setExported((image) => image + " " + (pdf.ok ? new TextDecoder().decode(pdf.value.subarray(1, 4)) : pdf.error.kind));
        } catch (error) {
          setExported(String(error));
        }
      };
      return createElement(
        Fragment,
        null,
        createElement("button", { id: "export", onClick: exportFirstPage }, "export"),
        createElement("output", { id: "exported" }, exported),
        createElement("button", { id: "open", onClick: () => setOpen(true) }, "open"),
        createElement(ExportDialog, {
          open,
          onOpenChange: setOpen,
          output,
          page: 0,
          settings: { ...ExportSettings.defaults, format: "pdf" },
          onSettingsChange: () => {},
          title: "sample",
          fileName: () => "sample",
        }),
        createElement(NovelViewer, { composed, typography, diagnostics }),
      );
    }
    createRoot(document.getElementById("root")).render(createElement(Preview));
  `,
};

/**
 * 利用者のプロジェクトを作る。ワークスペースのリンクは Vite がソースとして扱い、依存の読み込み方が変わるので、
 * 配布するファイルを node_modules に写す。
 */
async function createApp(): Promise<string> {
  // Vite は node_modules の下にあるプロジェクトの依存を走査しないので、リポジトリの外に作る
  const app = await mkdtemp(path.join(await realpath(tmpdir()), "kg-consumer-"));
  const scope = path.join(app, "node_modules/@sushichan044");
  const link = async (from: string, dependencies: readonly string[], to: string) =>
    Promise.all(
      dependencies.map(async (dependency) => {
        const target = path.join(to, "node_modules", dependency);
        await mkdir(path.dirname(target), { recursive: true });
        await symlink(await realpath(path.join(from, "node_modules", dependency)), target);
      }),
    );
  const install = async (from: string, name: string, files: readonly string[]) => {
    const to = path.join(scope, name);
    await Promise.all(
      ["package.json", ...files].map(async (file) =>
        cp(path.join(from, file), path.join(to, file), { recursive: true }),
      ),
    );
    const { dependencies } = v.parse(
      PackageManifest,
      JSON.parse(await readFile(path.join(from, "package.json"), "utf8")),
    );
    // kg-core は利用者のプロジェクトの直下に入れるので、kg-viewer の下にはリンクしない
    const external = Object.keys(dependencies).filter((name) => name !== "@sushichan044/kg-core");
    await link(from, external, to);
  };
  await Promise.all([
    ...Object.entries(APP_FILES).map(async ([name, content]) =>
      writeFile(path.join(app, name), content),
    ),
    link(viewerRoot, ["react", "react-dom"], app),
    install(coreRoot, "kg-core", ["dist"]),
    install(viewerRoot, "kg-viewer", ["dist", "src", "assets"]),
  ]);
  return app;
}

const test = base.extend<{ server: ViteDevServer }>({
  server: async ({}, use) => {
    const app = await createApp();
    const server = await createServer({
      configFile: false,
      root: app,
      logLevel: "silent",
      server: { port: 0, fs: { strict: false } },
      plugins: [react()],
      // README が案内する設定。足さないと動かない項目が増えたら、利用者の設定も壊れる
      worker: { format: "es" },
      optimizeDeps: {
        exclude: ["@sushichan044/kg-viewer", "harfbuzzjs"],
        include: [
          "react/compiler-runtime",
          "@sushichan044/kg-viewer > @base-ui/react/tooltip",
          "@sushichan044/kg-viewer > @base-ui/react/dialog",
        ],
      },
    });
    await server.listen();
    await use(server);
    await server.close();
    await rm(app, { recursive: true, force: true });
  },
});

test("runs on a Vite development server with the documented settings", async ({ server }) => {
  const url = server.resolvedUrls?.local[0];
  expect.assert(url !== undefined, "expected the server to listen");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", ({ message }) => errors.push(message));

  await page.goto(url);
  await expect
    .poll(
      async () => {
        const drawn = await page
          .locator(".kgv-glyph[data-text]")
          .evaluateAll((glyphs) => glyphs.map((glyph) => glyph.getAttribute("data-text")));
        return { errors, drawn };
      },
      { timeout: 30_000 },
    )
    .toEqual({ errors: [], drawn: ["interna-"] });

  await page.locator("#export").click();
  await expect
    .poll(async () => page.locator("#exported").textContent(), { timeout: 30_000 })
    .toBe("PNG PDF");

  await page.locator("#open").click();
  const download = page.waitForEvent("download");
  await page.locator(".kgv-export-start").click();
  expect((await download).suggestedFilename()).toBe("sample.pdf");

  await browser.close();
}, 60_000);
