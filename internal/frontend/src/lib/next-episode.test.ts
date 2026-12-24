import { expect, test } from "vite-plus/test";

import { nextEpisodeName } from "./next-episode";

test.for([
  { title: "空のフォルダー", names: [], current: null, expected: "第1話" },
  {
    title: "話数の最大の次",
    names: ["第1話 出会い.txt", "第2話.txt", "第10話 桜.txt"],
    current: "第1話 出会い.txt",
    expected: "第11話",
  },
  { title: "全角の数字", names: ["第９話.txt"], current: "第９話.txt", expected: "第１０話" },
  {
    title: "先頭の 0",
    names: ["01-原稿.txt", "02-続き.txt"],
    current: "02-続き.txt",
    expected: "03",
  },
  {
    title: "番号の無い原稿を開いているとき",
    names: ["プロット.txt", "第1話.txt"],
    current: "プロット.txt",
    expected: "第2話",
  },
  {
    title: "別の数え方をする原稿があるとき",
    names: ["第1話.txt", "番外編5.txt"],
    current: "第1話.txt",
    expected: "第2話",
  },
  { title: "番号の無い原稿だけのとき", names: ["短編.txt"], current: "短編.txt", expected: "" },
])("$title", ({ names, current, expected }) => {
  const name = nextEpisodeName(names, current);

  expect(name).toBe(expected);
});
