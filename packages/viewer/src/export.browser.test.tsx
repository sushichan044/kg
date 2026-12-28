import {
  composeManuscript,
  FontPreset,
  ManuscriptCredits,
  NovelCompositionSettings,
  novelComposer,
  parseManuscript,
} from "@sushichan044/kg-core";
import { snapdom } from "@zumer/snapdom";
import { strFromU8, unzipSync } from "fflate";
import { expect, test as base, vi } from "vite-plus/test";
import type { MockInstance } from "vite-plus/test";

import { exportManuscript, exportPageImages } from "./export";
import type { PageImage } from "./export";
import type { RenderTypography } from "./typography";

import "./styles.css";

// 600 dpi の描画は重いので、いちばん小さい紙を使う
const settings = NovelCompositionSettings.forPaper("a6", NovelCompositionSettings.defaults);
const typography: RenderTypography = {
  fontFaces: [],
  fontPreset: settings.appearance.fontPreset,
  fontFamily: FontPreset.of(settings.appearance.fontPreset).family,
  dispose: () => {},
};

function compose(composition = settings) {
  const source = Array.from({ length: 200 }, (_, index) => `　第${index}段落、English 12。`);
  const parsed = parseManuscript(source.join("\n"));
  expect.assert(parsed.ok);
  const composed = composeManuscript(parsed.value, {
    composer: novelComposer,
    settings: composition,
  });
  expect.assert(composed.ok);
  expect.assert(composed.value.layout.pages.length > 2);
  return composed.value;
}

const test = base.extend<{ terminate: MockInstance<Worker["terminate"]>; restoreMocks: undefined }>(
  {
    restoreMocks: [
      async ({}, use) => {
        await use(undefined);
        vi.restoreAllMocks();
      },
      { auto: true },
    ],
    terminate: async ({}, use) => {
      await use(vi.spyOn(Worker.prototype, "terminate"));
    },
  },
);

// 描いた中身を見ないテストで、重い描画を省く
function mockBlankCanvas(onDraw: () => void = () => {}) {
  vi.spyOn(snapdom, "toCanvas").mockImplementation(async (_, options) => {
    onDraw();
    const canvas = document.createElement("canvas");
    canvas.width = options?.width ?? 0;
    canvas.height = options?.height ?? 0;
    return canvas;
  });
}

async function collect(images: AsyncIterable<PageImage>): Promise<PageImage[]> {
  const collected: PageImage[] = [];
  for await (const image of images) collected.push(image);
  return collected;
}

// 画素のうち、黒いものの割合
async function inkOf({ bytes }: PageImage, type = "image/png") {
  const bitmap = await createImageBitmap(new Blob([bytes], { type }));
  const { width, height } = bitmap;
  const context = new OffscreenCanvas(width, height).getContext("2d");
  expect.assert(context !== null);
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  let black = 0;
  for (let index = 0; index < data.length; index += 4) if (data[index] === 0) black += 1;
  return { width, height, ratio: black / (width * height) };
}

// 画面の外に描いた紙が残っていないか
const stages = () => document.querySelectorAll(".kgv-sheet").length;

test("draws the chosen pages at 600 dpi in the given order", async ({ terminate }) => {
  const composed = compose();
  const { paperWidthMm, paperHeightMm } = composed.layout.geometry;

  const images = await collect(exportPageImages({ composed, typography, pages: [2, 0] }));

  expect(images.map(({ index }) => index)).toEqual([2, 0]);
  const drawn = await Promise.all(images.map(async (image) => inkOf(image)));
  for (const { width, height, ratio } of drawn) {
    expect(width).toBe(Math.round((paperWidthMm * 600) / 25.4));
    expect(height).toBe(Math.round((paperHeightMm * 600) / 25.4));
    expect(ratio).toBeGreaterThan(0.001);
    expect(ratio).toBeLessThan(0.5);
  }
  expect(stages()).toBe(0);
  expect(terminate).toHaveBeenCalledTimes(1);
}, 60_000);

test("writes a grayscale BMP that the browser can read", async () => {
  const composed = compose();
  const { paperWidthMm } = composed.layout.geometry;

  const [image] = await collect(
    exportPageImages({ composed, typography, pages: [0], format: "bmp", color: "grayscale" }),
  );

  expect.assert(image !== undefined);
  const { width, ratio } = await inkOf(image, "image/bmp");
  expect(width).toBe(Math.round((paperWidthMm * 600) / 25.4));
  expect(ratio).toBeGreaterThan(0.001);
  expect(ratio).toBeLessThan(0.5);
}, 60_000);

test("adds the bleed around the finished size", async () => {
  const composed = compose();
  const { paperWidthMm, paperHeightMm } = composed.layout.geometry;

  const [image] = await collect(exportPageImages({ composed, typography, pages: [0], bleedMm: 3 }));

  expect.assert(image !== undefined);
  const { width, height, ratio } = await inkOf(image);
  expect(width).toBe(Math.round(((paperWidthMm + 6) * 600) / 25.4));
  expect(height).toBe(Math.round(((paperHeightMm + 6) * 600) / 25.4));
  expect(ratio).toBeGreaterThan(0.001);
}, 60_000);

test.for([-1, Number.NaN])("rejects a bleed of %s", async (bleedMm) => {
  const result = collect(exportPageImages({ composed: compose(), typography, bleedMm }));

  await expect(result).rejects.toThrow(RangeError);
});

test.for([
  { name: "from the given number", options: { startPageNumber: 11 }, numbers: ["13", "11"] },
  { name: "not at all", options: { showPageNumber: false }, numbers: [undefined, undefined] },
])("numbers the pages $name", { timeout: 60_000 }, async ({ options, numbers }) => {
  mockBlankCanvas();
  const drawn: Array<string | undefined> = [];

  await collect(
    exportPageImages({
      composed: compose(),
      typography,
      pages: [2, 0],
      ...options,
      decoratePage: (paper) => {
        drawn.push(paper.querySelector<HTMLElement>(".kgv-folio")?.dataset["text"]);
      },
    }),
  );

  expect(drawn).toEqual(numbers);
});

test("keeps a decoration on its own page", async () => {
  const composed = compose();
  const images = await collect(
    exportPageImages({
      composed,
      typography,
      pages: [0, 1],
      decoratePage: (paper, index) => {
        if (index !== 0) return;
        const cover = document.createElement("div");
        cover.style.cssText = "position:absolute;inset:0;background:black";
        paper.style.position = "relative";
        paper.append(cover);
      },
    }),
  );

  const [first, second] = await Promise.all(images.map(async (image) => inkOf(image)));

  expect(first?.ratio).toBeGreaterThan(0.9);
  expect(second?.ratio).toBeLessThan(0.5);
}, 60_000);

test("cleans up when the caller stops early", async ({ terminate }) => {
  mockBlankCanvas();
  const received: number[] = [];

  for await (const { index } of exportPageImages({ composed: compose(), typography })) {
    received.push(index);
    if (index === 0) break;
  }

  expect(received).toEqual([0]);
  expect(stages()).toBe(0);
  expect(terminate).toHaveBeenCalledTimes(1);
}, 60_000);

test("stops with the reason of the abort while a page is drawn", async ({ terminate }) => {
  const controller = new AbortController();
  const reason = new Error("cancelled");
  mockBlankCanvas(() => {
    controller.abort(reason);
  });

  const result = collect(
    exportPageImages({ composed: compose(), typography, signal: controller.signal }),
  );

  await expect(result).rejects.toBe(reason);
  expect(stages()).toBe(0);
  expect(terminate).toHaveBeenCalledTimes(1);
});

test("rejects with a readable error when the worker stops", async ({ terminate }) => {
  mockBlankCanvas();
  // 最初のページを送る代わりに、Worker が異常終了したときの error イベントを起こす
  vi.spyOn(Worker.prototype, "postMessage").mockImplementation(function (this: Worker) {
    this.dispatchEvent(new Event("error"));
  });

  const result = collect(exportPageImages({ composed: compose(), typography }));

  await expect(result).rejects.toThrow("画像を書き出す処理が停止しました");
  expect(stages()).toBe(0);
  expect(terminate).toHaveBeenCalledTimes(1);
}, 60_000);

test("rejects when the browser returns a smaller canvas", async ({ terminate }) => {
  vi.spyOn(snapdom, "toCanvas").mockResolvedValue(document.createElement("canvas"));

  const result = collect(exportPageImages({ composed: compose(), typography }));

  await expect(result).rejects.toThrow("このブラウザでは必要な解像度の画像を生成できませんでした");
  expect(stages()).toBe(0);
  expect(terminate).toHaveBeenCalledTimes(1);
});

test("puts every page and its text, with the title first, in a ZIP", async () => {
  mockBlankCanvas();
  const composed = compose(ManuscriptCredits.place(settings, { title: "題名", author: "著者" }));
  const count = composed.layout.pages.length;
  const progress: string[] = [];

  const exported = await exportManuscript({
    composed,
    typography,
    format: "png",
    page: null,
    title: "題名",
    onProgress: (done, total) => progress.push(`${done}/${total}`),
  });

  expect.assert(exported.ok);
  expect(exported.value.suffix).toBe(".zip");
  const entries = unzipSync(new Uint8Array(await exported.value.file.arrayBuffer()));
  const stems = Array.from({ length: count }, (_, index) => String(index + 1).padStart(3, "0"));
  expect(Object.keys(entries)).toEqual(stems.flatMap((stem) => [`${stem}.png`, `${stem}.alt.txt`]));
  const texts = stems.slice(0, 2).map((stem) => {
    const text = entries[`${stem}.alt.txt`];
    expect.assert(text !== undefined);
    return strFromU8(text);
  });
  expect(texts[0]).toMatch(/^題名\n著者\n\n　第0段落/u);
  expect(texts[1]).not.toContain("題名");
  expect(progress.at(-1)).toBe(`${count}/${count}`);
});

test("exports one page as an image file", async () => {
  mockBlankCanvas();

  const exported = await exportManuscript({
    composed: compose(),
    typography,
    format: "bmp",
    page: 1,
    title: "題名",
  });

  expect.assert(exported.ok);
  expect(exported.value.suffix).toBe("_002.bmp");
  expect(await exported.value.file.slice(0, 2).text()).toBe("BM");
});
