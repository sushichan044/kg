import { describe, expect, test } from "vite-plus/test";

import { NumeralPunctuation } from "./numeral-punctuation";

function marked(text: string): string[] {
  const values = Array.from(text);
  return [...NumeralPunctuation.collect(values)].map((index) =>
    values.slice(index - 1, index + 2).join(""),
  );
}

describe("punctuation inside kanji numerals", () => {
  test.each([
    ["二、三人が来た", ["二、三"]],
    ["四十五、六の男", ["五、六"]],
    ["三・一四", ["三・一"]],
    ["五・一五事件", ["五・一"]],
    ["一、二〇〇円", ["一、二"]],
    ["一二、三四五、六七八", ["二、三", "五、六"]],
    ["１．５倍", ["１．５"]],
    ["３，０００円", ["３，０"]],
    ["２、３人", ["２、３"]],
  ])("recognizes %s", (text, expected) => {
    const result = marked(text);

    expect(result).toEqual(expected);
  });

  test.each([
    "一、二、三と数える",
    "唯一、二人だけが残った",
    "三、一の順",
    "二十、三十代",
    "赤・一番",
    "その二、次の章",
    "１．はじめに",
  ])("leaves the sentence punctuation in %s alone", (text) => {
    const result = marked(text);

    expect(result).toEqual([]);
  });
});
