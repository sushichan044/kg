import { describe, expect, test } from "vite-plus/test";

import { Hyphenation } from "./hyphenation";

function hyphenated(text: string): string {
  const points = Hyphenation.points(text);
  return Array.from(text, (value, index) => (points.has(index) ? `-${value}` : value)).join("");
}

describe("Hyphenation.points", () => {
  test.each([
    ["international", "in-ter-na-tional"],
    ["Christmas", "Christ-mas"],
    ["(conversation),", "(con-ver-sa-tion),"],
    ["good conversation", "good con-ver-sa-tion"],
  ])("divides %s between syllables", (text, expected) => {
    const actual = hyphenated(text);

    expect(actual).toBe(expected);
  });

  test.each([
    "Hello",
    "UNESCO",
    "JavaScript",
    "example.com/international",
    "couldn't",
    "international2",
  ])("keeps %s whole", (text) => {
    const actual = hyphenated(text);

    expect(actual).toBe(text);
  });
});
