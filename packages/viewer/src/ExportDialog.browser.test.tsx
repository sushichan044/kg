import {
  composeManuscript,
  FontPreset,
  ManuscriptResult,
  NovelCompositionSettings,
  novelComposer,
  parseManuscript,
} from "@sushichan044/kg-core";
import { useState } from "react";
import { expect, test as base, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { exportManuscript } from "./export";
import type { ExportManuscriptOptions } from "./export";
import { ExportSettings } from "./export-settings";
import { ExportDialog } from "./ExportDialog";
import type { ManuscriptOutput } from "./manuscript-session";

import "./styles.css";

vi.mock(import("./export"), { spy: true });

function outputOf(source: string): ManuscriptOutput {
  const settings = NovelCompositionSettings.forPaper("a6", NovelCompositionSettings.defaults);
  const parsed = parseManuscript(source);
  expect.assert(parsed.ok);
  const composed = composeManuscript(parsed.value, { composer: novelComposer, settings });
  expect.assert(composed.ok);
  const { fontPreset } = settings.appearance;
  return {
    composed: composed.value,
    diagnostics: [],
    proofreadFailure: null,
    typography: {
      fontFaces: [],
      fontPreset,
      fontFamily: FontPreset.of(fontPreset).family,
      dispose: () => {},
    },
  };
}

const output = outputOf("　本文です。\n".repeat(100));

function Harness({ result = output }: Readonly<{ result?: ManuscriptOutput | null }>) {
  const [open, setOpen] = useState(true);
  const [settings, setSettings] = useState<ExportSettings>(ExportSettings.defaults);
  return (
    <ExportDialog
      open={open}
      onOpenChange={setOpen}
      output={result}
      page={1}
      settings={settings}
      onSettingsChange={setSettings}
      title="題名"
      fileName={() => "novel"}
    />
  );
}

/**
 * 呼ばれてから、テストが終わらせるまで続く書き出し
 */
function holdExport() {
  type Exported = Awaited<ReturnType<typeof exportManuscript>>;
  let resolve: (exported: Exported) => void = () => {};
  let reject: (reason: Error) => void = () => {};
  const finished = new Promise<Exported>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  const calls: ExportManuscriptOptions[] = [];
  vi.mocked(exportManuscript).mockImplementationOnce(async (options) => {
    calls.push(options);
    options.signal?.addEventListener("abort", () => {
      reject(new Error("aborted"));
    });
    return finished;
  });
  return { resolve, reject, calls };
}

const test = base.extend<{ downloads: string[] }>({
  downloads: [
    async ({}, use) => {
      const names: string[] = [];
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        names.push(this.download);
      });
      await use(names);
      click.mockRestore();
    },
    { auto: true },
  ],
});

const dialog = page.getByRole("dialog", { name: "書き出し" });

test("shows the progress and downloads the file", async ({ downloads }) => {
  const held = holdExport();
  await render(<Harness />);

  await dialog.getByRole("button", { name: "PNGを書き出す" }).click();
  await vi.waitFor(() => {
    expect(held.calls).toHaveLength(1);
  });
  held.calls[0]?.onProgress?.(1, 3);

  await expect.element(dialog.getByText("書き出し中 1/3")).toBeVisible();
  held.resolve(ManuscriptResult.succeed({ file: new Blob(), suffix: ".zip" }));
  await expect.element(dialog.getByText("書き出しました")).toBeVisible();
  expect(held.calls[0]).toMatchObject({ format: "png", page: null, bleedMm: 0, title: "題名" });
  expect(downloads).toEqual(["novel.zip"]);
});

test("exports the visible page and its alternative text", async ({ downloads }) => {
  const held = holdExport();
  await render(<Harness />);
  await dialog.getByRole("radio", { name: "BMP" }).click();
  await dialog.getByRole("radio", { name: "5mm" }).click();
  await dialog.getByRole("radio", { name: "2ページ目" }).click();

  await dialog.getByRole("button", { name: "altテキストを保存" }).click();
  await dialog.getByRole("button", { name: "BMPを書き出す" }).click();

  held.resolve(ManuscriptResult.succeed({ file: new Blob(), suffix: "_002.bmp" }));
  await expect.element(dialog.getByText("書き出しました")).toBeVisible();
  expect(held.calls[0]).toMatchObject({ format: "bmp", page: 1, bleedMm: 5 });
  expect(downloads).toEqual(["novel_002.alt.txt", "novel_002.bmp"]);
});

test("stays open during an export until it is stopped", async ({ downloads }) => {
  const held = holdExport();
  await render(<Harness />);
  await dialog.getByRole("button", { name: "PNGを書き出す" }).click();
  await vi.waitFor(() => {
    expect(held.calls).toHaveLength(1);
  });

  await page.getByRole("button", { name: "中止" }).click();

  await expect.element(dialog.getByText("書き出しを中止しました")).toBeVisible();
  expect(downloads).toEqual([]);
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect.element(dialog).not.toBeInTheDocument();
});

test("does not download after it is unmounted", async ({ downloads }) => {
  const held = holdExport();
  const screen = await render(<Harness />);
  await dialog.getByRole("button", { name: "PNGを書き出す" }).click();
  await vi.waitFor(() => {
    expect(held.calls).toHaveLength(1);
  });

  await screen.unmount();

  await vi.waitFor(() => {
    expect(held.calls[0]?.signal?.aborted).toBe(true);
  });
  expect(downloads).toEqual([]);
});

test("tells why an export failed and can start again", async ({ downloads }) => {
  const held = holdExport();
  await render(<Harness />);
  const start = dialog.getByRole("button", { name: "PNGを書き出す" });
  await start.click();
  await vi.waitFor(() => {
    expect(held.calls).toHaveLength(1);
  });

  held.reject(new Error("画像の生成に失敗しました"));

  await expect.element(dialog.getByText("画像の生成に失敗しました")).toBeVisible();
  await expect.element(start).toHaveAttribute("aria-disabled", "false");
  expect(downloads).toEqual([]);
});

test("cannot start without a result", async () => {
  vi.mocked(exportManuscript).mockClear();
  await render(<Harness result={null} />);
  const start = dialog.getByRole("button", { name: "PNGを書き出す" });

  await start.click({ force: true });

  await expect.element(start).toHaveAttribute("aria-disabled", "true");
  expect(exportManuscript).not.toHaveBeenCalled();
});
