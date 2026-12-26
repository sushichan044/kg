import * as v from "valibot";
import { expect, test } from "vite-plus/test";

import { parseManuscript } from "../parser/parse-manuscript";
import { composeManuscript } from "./compose-manuscript";
import type { ComposedTextFrame } from "./composed-text-frame";
import { NovelCompositionSettings } from "./composition-settings";
import { createManuscriptReceiver, createManuscriptSender } from "./manuscript-transfer";
import { createNovelComposer } from "./novel-composer";
import type { RunMeasurer } from "./run-measurer";
import { logicalRunMeasurer } from "./run-measurer";
import type { TextFrame } from "./text-frame";

const TITLE: TextFrame = {
  page: "first",
  text: "吾輩は猫である",
  rightMm: 0,
  topMm: 0,
  widthMm: 12,
  heightMm: 40,
  fontSizeQ: 16,
  linePitchQ: 24,
};

const composerOf = (measurer: RunMeasurer = logicalRunMeasurer) => {
  const composer = createNovelComposer({ measurer });
  return (
    source: string,
    frames?: readonly TextFrame[],
    base: NovelCompositionSettings = NovelCompositionSettings.defaults,
  ) => {
    const parsed = parseManuscript(source);
    expect.assert(parsed.ok);
    return composeManuscript(parsed.value, {
      composer,
      settings: frames === undefined ? base : { ...base, frames },
    });
  };
};

function composed(source: string, frames?: readonly TextFrame[], base?: NovelCompositionSettings) {
  const result = composerOf()(source, frames, base);
  expect.assert(result.ok);
  return result.value;
}

const textOf = ({ lines }: ComposedTextFrame) =>
  lines.map(({ line }) => line.items.map((item) => ("value" in item ? item.value : "")).join(""));

test("composes a frame on the first page without moving the body", () => {
  const plain = composed("本文です。");

  const { layout } = composed("本文です。", [TITLE]);

  expect(plain.layout.frames).toEqual([]);
  expect(layout.pages).toEqual(plain.layout.pages);
  expect(layout.stats).toEqual(plain.layout.stats);
  expect(layout.frames).toMatchObject([
    { pageIndex: 0, rightMm: 0, topMm: 0, cellSizeMm: 4, linePitchMm: 6, overflows: false },
  ]);
  expect(layout.frames.map(textOf)).toEqual([["吾輩は猫である"]]);
});

test("folds the text at the height of the frame and at its line breaks", () => {
  const frame = { ...TITLE, text: "一二三四五六七八九十甲乙\n丙", widthMm: 16 };

  const { layout } = composed("本文です。", [frame]);

  expect(layout.frames.map(textOf)).toEqual([["一二三四五六七八九十", "甲乙", "丙"]]);
  expect(layout.frames[0]?.overflows).toBe(false);
});

test("keeps the lines that do not fit and reports them", () => {
  const frame = { ...TITLE, text: "一\n二\n三", widthMm: 15.9 };

  const { layout } = composed("本文です。", [frame]);

  expect(layout.frames.map(textOf)).toEqual([["一", "二", "三"]]);
  expect(layout.frames[0]?.overflows).toBe(true);
});

test.for([
  { align: "start", offsetEm: 0 },
  { align: "center", offsetEm: 4.25 },
  { align: "end", offsetEm: 8.5 },
] as const)("aligns a line to the $align of the frame", ({ align, offsetEm }) => {
  const { layout } = composed("本文です。", [{ ...TITLE, text: "漱石", heightMm: 42, align }]);

  expect(layout.frames[0]?.lines[0]?.offsetEm).toBeCloseTo(offsetEm);
});

test.for([
  { name: "a font size of zero", change: { fontSizeQ: 0 } },
  { name: "a font size that is not finite", change: { fontSizeQ: Number.POSITIVE_INFINITY } },
  { name: "a frame narrower than a character", change: { widthMm: 3.9 } },
  { name: "a frame shorter than a character", change: { heightMm: 3.9 } },
])("rejects $name", ({ change }) => {
  const result = composerOf()("本文です。", [{ ...TITLE, ...change }]);

  expect(result).toMatchObject({ ok: false, error: { kind: "InvalidSettings" } });
});

test("keeps the frames when the paper and the margins change", () => {
  const settings = { ...NovelCompositionSettings.defaults, frames: [TITLE] };

  const paper = NovelCompositionSettings.forPaper("a6", settings);
  const margins = NovelCompositionSettings.fillMargins(
    { topMm: 10, bottomMm: 10, innerMm: 10, outerMm: 10 },
    settings,
  );

  expect(paper.frames).toEqual([TITLE]);
  expect.assert(margins.ok);
  expect(margins.value.frames).toEqual([TITLE]);
});

test("measures neither the body nor the frame again when the other changes", () => {
  const requests: string[] = [];
  const compose = composerOf((request) => {
    requests.push(request.text);
    return logicalRunMeasurer(request);
  });
  compose("本文です。", [TITLE]);
  requests.length = 0;

  compose("麒麟", [TITLE]);
  compose("麒麟", [{ ...TITLE, text: "鳳凰" }]);

  expect(new Set(requests)).toEqual(new Set(["麒", "麟", "鳳", "凰"]));
});

test("passes the frames to another thread", () => {
  const compose = composerOf();
  const sender = createManuscriptSender();
  const receiver = createManuscriptReceiver();

  for (const text of ["吾輩は猫である", "坊っちゃん"]) {
    const result = compose("本文です。", [{ ...TITLE, text }]);
    expect.assert(result.ok);

    const received = receiver.receive(
      globalThis.structuredClone(sender.send(result.value, receiver.known())),
    );

    expect(received.layout).toEqual(result.value.layout);
  }
});

test("assembles frames that satisfy the published schema", () => {
  const { layoutSchema } = createNovelComposer({ measurer: logicalRunMeasurer });
  const { layout } = composed("本文です。", [TITLE]);

  const result = v.safeParse(layoutSchema, globalThis.structuredClone(layout));

  expect(result.success).toBe(true);
});
