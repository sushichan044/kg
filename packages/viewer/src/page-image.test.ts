import { inflateSync } from "node:zlib";

import { expect, test } from "vite-plus/test";

import { encodePageImage } from "./page-image";

const PIXELS_PER_METER = Math.round(600 / 0.0254);

// 黒、白、暗い灰色の 3 画素と、透明、白、黒の 3 画素
const image = {
  width: 3,
  height: 2,
  data: new Uint8ClampedArray([
    0, 0, 0, 255, 255, 255, 255, 255, 120, 120, 120, 255, 0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0,
    255,
  ]),
};

test.for([
  { color: "monochrome", bitDepth: 1, rows: [0, 0b01000000, 0, 0b11000000] },
  { color: "grayscale", bitDepth: 8, rows: [0, 0, 255, 120, 0, 255, 255, 0] },
] as const)("encodes a 600 dpi $color PNG", async ({ color, bitDepth, rows }) => {
  const png = await encodePageImage(image, { format: "png", color });

  expect(Array.from(png.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(png.buffer);
  expect(view.getUint32(16)).toBe(3);
  expect(view.getUint32(20)).toBe(2);
  expect(png[24]).toBe(bitDepth);
  expect(png[25]).toBe(0);
  expect(new TextDecoder().decode(png.subarray(37, 41))).toBe("pHYs");
  expect(view.getUint32(41)).toBe(PIXELS_PER_METER);
  expect(view.getUint32(45)).toBe(PIXELS_PER_METER);
  const compressedSize = view.getUint32(54);
  expect(new TextDecoder().decode(png.subarray(58, 62))).toBe("IDAT");
  expect(Array.from(inflateSync(png.subarray(62, 62 + compressedSize)))).toEqual(rows);
});

test.for([
  // 行は 4 バイトにそろえ、下の行から並べる
  { color: "monochrome", bitDepth: 1, colors: 2, rows: [0b11000000, 0, 0, 0, 0b01000000, 0, 0, 0] },
  { color: "grayscale", bitDepth: 8, colors: 256, rows: [255, 255, 0, 0, 0, 255, 120, 0] },
] as const)("encodes a 600 dpi $color BMP", async ({ color, bitDepth, colors, rows }) => {
  const bmp = await encodePageImage(image, { format: "bmp", color });

  const view = new DataView(bmp.buffer);
  const pixelOffset = 54 + colors * 4;
  expect(new TextDecoder().decode(bmp.subarray(0, 2))).toBe("BM");
  expect(view.getUint32(2, true)).toBe(bmp.length);
  expect(view.getUint32(10, true)).toBe(pixelOffset);
  expect(view.getInt32(18, true)).toBe(3);
  expect(view.getInt32(22, true)).toBe(2);
  expect(view.getUint16(28, true)).toBe(bitDepth);
  expect(view.getInt32(38, true)).toBe(PIXELS_PER_METER);
  expect(view.getInt32(42, true)).toBe(PIXELS_PER_METER);
  expect(Array.from(bmp.subarray(54, 58))).toEqual([0, 0, 0, 0]);
  expect(Array.from(bmp.subarray(pixelOffset - 4, pixelOffset))).toEqual([255, 255, 255, 0]);
  expect(Array.from(bmp.subarray(pixelOffset))).toEqual(rows);
});
