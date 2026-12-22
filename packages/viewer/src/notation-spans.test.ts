import { kakuyomuParser, parseManuscript, pixivParser } from "@sushichan044/kg-core";
import { expect, test } from "vite-plus/test";

import { findNotations, hanRunAt, skipMarker } from "./notation-spans";

const parsers = { kakuyomu: kakuyomuParser, pixiv: pixivParser };

test.for([
  { notation: "kakuyomu", source: "あの｜山の脈《さんみゃく》と海辺《うみべ》で《《待つ》》。" },
  { notation: "kakuyomu", source: "｜《そのまま》と|b《ビー》と《記号》" },
  { notation: "kakuyomu", source: "𠮷野家《よしのや》" },
  {
    notation: "pixiv",
    source: "あの[[rb: 山脈 > さんみゃく]]で[[emphasismark:待つ > ・]][b:太字]。",
  },
] as const)("finds the notations that core reads in $source", ({ notation, source }) => {
  const parsed = parseManuscript(source, { parser: parsers[notation] });
  expect.assert(parsed.ok);
  const expected = parsed.value.annotations
    .filter(({ kind }) => kind === "ruby" || kind === "emphasis")
    .map(({ kind, range }) => ({ kind, start: range.source.start, end: range.source.end }));

  const found = findNotations(source, notation);

  expect(found.map(({ kind, start, end }) => ({ kind, start, end }))).toEqual(expected);
});

test("finds notations that are still being typed", () => {
  const kakuyomu = findNotations("｜山脈《》《《》》", "kakuyomu");
  const pixiv = findNotations("[[rb:山脈 > ]]", "pixiv");

  expect(kakuyomu.map(({ slots }) => slots)).toEqual([
    [
      { start: 1, end: 3 },
      { start: 4, end: 4 },
    ],
    [{ start: 7, end: 7 }],
  ]);
  expect(pixiv.map(({ slots }) => slots)).toEqual([
    [
      { start: 5, end: 7 },
      { start: 10, end: 10 },
    ],
  ]);
});

test("finds the kanji that touches the caret", () => {
  const line = "あの山脈は";

  const found = [1, 2, 3, 4, 5].map((offset) => hanRunAt(line, offset));

  const run = { start: 2, end: 4 };
  expect(found).toEqual([null, null, run, run, null]);
});

test("skips a whole marker in either direction", () => {
  const line = "[[rb:山 > やま]]。";

  expect(skipMarker(line, "pixiv", 0, "forward")).toBe(5);
  expect(skipMarker(line, "pixiv", 5, "forward")).toBeNull();
  expect(skipMarker(line, "pixiv", 6, "forward")).toBe(9);
  expect(skipMarker(line, "pixiv", 13, "backward")).toBe(11);
  expect(skipMarker(line, "pixiv", 5, "backward")).toBe(0);
});
