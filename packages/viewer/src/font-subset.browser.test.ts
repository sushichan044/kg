import * as hb from "harfbuzzjs";
import { expect, test as base } from "vite-plus/test";

import { subsetFont } from "./font-subset";

const FONTS = ["GenEiKoburiMin6-R", "RinMincho-Regular", "RinMincho-Bold"] as const;

const test = base.extend<{
  load: (name: (typeof FONTS)[number]) => Promise<ArrayBuffer>;
}>({
  load: async ({}, use) => {
    await use(async (name) => {
      const response = await fetch(new URL(`../assets/${name}.ttf`, import.meta.url));
      return response.arrayBuffer();
    });
  },
});

const fontOf = (data: ArrayBuffer | Uint8Array) => new hb.Font(new hb.Face(new hb.Blob(data)));

test.for(FONTS)(
  "keeps the shape and the width of the used glyphs in %s",
  async (name, { load }) => {
    const file = await load(name);
    const original = fontOf(file);
    const used = ["国", "が", "ゃ", "A", "。"].map((text) => {
      const glyph = original.nominalGlyph(text.codePointAt(0) ?? 0);
      expect.assert(glyph !== undefined && glyph > 0);
      return glyph;
    });

    const { data, widthOf } = await subsetFont(file, used);

    const subset = fontOf(data);
    expect(used.map((glyph) => subset.glyphToPath(glyph))).toEqual(
      used.map((glyph) => original.glyphToPath(glyph)),
    );
    // PDF に書く字幅が、埋め込むフォントの字幅と違うと、印刷所の検査で止まる
    expect(used.map(widthOf)).toEqual(
      used.map((glyph) => Math.round((subset.glyphHAdvance(glyph) * 1000) / subset.face.upem)),
    );
    expect(data.length).toBeLessThan(file.byteLength / 10);
  },
);

test("drops the outlines of the other glyphs", async ({ load }) => {
  const file = await load("RinMincho-Regular");
  const original = fontOf(file);
  const [used, other] = ["国", "語"].map((text) => original.nominalGlyph(text.codePointAt(0) ?? 0));
  expect.assert(used !== undefined && other !== undefined);

  const { data } = await subsetFont(file, [used]);

  expect(original.glyphToPath(other)).not.toBe("");
  expect(fontOf(data).glyphToPath(other)).toBe("");
});
