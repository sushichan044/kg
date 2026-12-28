import {
  composeManuscript,
  FontPreset,
  NovelCompositionSettings,
  novelComposer,
  parseManuscript,
} from "@sushichan044/kg-core";
import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { ExportSettings } from "./export-settings";
import { ExportDialog } from "./ExportDialog";

import "./styles.css";

// 書き出しの処理の読み込みが終わらない
vi.mock("./export", async () => new Promise(() => {}));

test("can be stopped while the export code is loading", async () => {
  const settings = NovelCompositionSettings.defaults;
  const parsed = parseManuscript("本文です。");
  expect.assert(parsed.ok);
  const composed = composeManuscript(parsed.value, { composer: novelComposer, settings });
  expect.assert(composed.ok);
  const { fontPreset } = settings.appearance;
  await render(
    <ExportDialog
      open
      onOpenChange={() => {}}
      output={{
        composed: composed.value,
        diagnostics: [],
        proofreadFailure: null,
        typography: {
          fontFaces: [],
          fontPreset,
          fontFamily: FontPreset.of(fontPreset).family,
          dispose: () => {},
        },
      }}
      page={0}
      settings={{ ...ExportSettings.defaults, format: "pdf" }}
      onSettingsChange={() => {}}
      title="題名"
      fileName={() => "novel"}
    />,
  );
  await page.getByRole("button", { name: "PDFを書き出す" }).click();

  await page.getByRole("button", { name: "中止" }).click();

  await expect.element(page.getByText("書き出しを中止しました")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "閉じる" })).toBeVisible();
});
