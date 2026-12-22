import { describe, expect, test as base } from "vite-plus/test";

import type { NovelCompositionSettings } from "../composer/composition-settings";
import { createManuscriptReceiver, createManuscriptSender } from "../composer/manuscript-transfer";
import type { NovelLine } from "../composer/novel-line";
import { logicalRunMeasurer } from "../composer/run-measurer";
import { parseManuscript } from "../parser/parse-manuscript";
import type { ParsedManuscript } from "../parser/parsed-manuscript";
import type { Book, BookSection } from "./book";
import { createBookComposer } from "./book-composer";
import type { BookContent } from "./book-content";
import { BookSettings } from "./book-settings";
import { composeBook } from "./compose-book";
import { ComposeBookError } from "./compose-book-error";
import type { BookPage, ComposedBook } from "./composed-book";

const { defaults: SETTINGS } = BookSettings;
const { linesPerStage, stagesPerPage, lineLengthEm } = SETTINGS.composition.flow;
const LINES_PER_PAGE = linesPerStage * stagesPerPage;

function manuscript(lines: number): ParsedManuscript {
  const parsed = parseManuscript(
    Array.from({ length: lines }, (_, index) => `　${index}行目。`).join("\n"),
  );
  expect.assert(parsed.ok, "fixture did not parse");
  return parsed.value;
}

const section = (lines: number, names: Partial<BookSection> = {}): BookSection => ({
  kind: "section",
  manuscript: manuscript(lines),
  ...names,
});

type Options = Readonly<{ settings?: BookSettings; content?: BookContent }>;
type Compose = (parts: Book["parts"], options?: Options) => ComposedBook;

const book = (parts: Book["parts"]): Book => ({ title: "夜の図書館", author: "山田", parts });

const test = base.extend<{ compose: Compose }>({
  compose: async ({}, use) => {
    const composer = createBookComposer({ measurer: logicalRunMeasurer });
    await use((parts, { settings = SETTINGS, content = {} }: Options = {}) => {
      const composed = composeBook(book(parts), {
        composer,
        settings,
        content,
      });
      expect.assert(composed.ok, "fixture did not compose");
      return composed.value;
    });
  },
});

function sectionAt(composed: ComposedBook, index: number) {
  const part = composed.parts[index];
  expect.assert(part?.kind === "section", "expected a section");
  return part;
}

function openingAt(composed: ComposedBook, index: number) {
  const opening = composed.parts[index]?.opening;
  expect.assert(opening != null, "expected an opening");
  return opening;
}

const textOf = ({ items }: NovelLine) =>
  items.map((item) => ("value" in item ? item.value : "")).join("");

const placeOf = ({ number, side, content }: BookPage) => [
  number,
  side,
  content.kind === "blank" ? "blank" : `${content.part}-${content.page}`,
];

describe("page order", () => {
  test("starts on the left and alternates sides", ({ compose }) => {
    const composed = compose([section(LINES_PER_PAGE)]);

    expect(composed.pages.map(placeOf)).toEqual([
      [1, "left", "0-0"],
      [2, "right", "0-1"],
    ]);
  });

  test("puts a blank page behind a title page", ({ compose }) => {
    const composed = compose([{ kind: "title-page", back: "blank" }, section(1)]);

    expect(composed.pages.map(placeOf)).toEqual([
      [1, "left", "0-0"],
      [2, "right", "blank"],
      [3, "left", "1-0"],
    ]);
  });

  test("starts the next part on the back of a title page even with next-odd-page", ({
    compose,
  }) => {
    const composed = compose([{ kind: "title-page", back: "next-part" }, section(1), section(1)], {
      settings: { ...SETTINGS, sectionStart: "next-odd-page" },
    });

    expect(composed.pages.map(placeOf)).toEqual([
      [1, "left", "0-0"],
      [2, "right", "1-0"],
      [3, "left", "2-0"],
    ]);
  });

  test("fills with blank pages to reach an odd page", ({ compose }) => {
    const composed = compose(
      [section(1), section(1), { kind: "title-page", back: "next-part" }, section(1)],
      { settings: { ...SETTINGS, sectionStart: "next-odd-page", firstPageNumber: 2 } },
    );

    expect(composed.pages.map(placeOf)).toEqual([
      [2, "right", "blank"],
      [3, "left", "0-0"],
      [4, "right", "blank"],
      [5, "left", "1-0"],
      [6, "right", "blank"],
      [7, "left", "2-0"],
      [8, "right", "3-0"],
    ]);
  });
});

describe("opening", () => {
  test("reserves the same lines in every column block of the first page only", ({ compose }) => {
    const composed = compose([section(LINES_PER_PAGE * 2)]);

    const { reserved } = openingAt(composed, 0);
    const pages = sectionAt(composed, 0).composed.layout.pages.map(({ stages }) =>
      stages.map(({ lines }) => lines.findIndex(({ padding }) => padding !== true)),
    );
    expect(reserved).toEqual({ start: 0, end: 4 });
    expect(pages).toEqual([
      [4, 4],
      [0, 0],
      [0, -1],
    ]);
  });

  test("sets the title from the top and the author to the bottom of the text area", ({
    compose,
  }) => {
    const composed = compose([section(1)]);

    const { cellSizeMm, contentHeightMm } = composed.geometry;
    const [title, author] = openingAt(composed, 0).lines;
    expect.assert(title !== undefined && author !== undefined);
    expect(textOf(title.line)).toBe("夜の図書館");
    expect(title).toMatchObject({ scale: 1.3, inlineOffsetEm: 0 });
    expect(textOf(author.line)).toBe("山田");
    expect(author.inlineOffsetEm + 2).toBeCloseTo(contentHeightMm / cellSizeMm);
    expect(author.blockOffsetEm).toBeGreaterThan(title.blockOffsetEm + title.scale);
  });

  test("folds a long title with an indent and reserves more lines", ({ compose }) => {
    const composed = compose([section(1, { title: "題".repeat(lineLengthEm * 2) })]);

    const { reserved, lines } = openingAt(composed, 0);
    expect(lines.map(({ inlineOffsetEm }) => inlineOffsetEm).slice(0, 2)).toEqual([0, 1.3]);
    expect(lines.length).toBe(3);
    expect(reserved.end).toBeGreaterThan(4);
  });

  test("leaves the body alone when there is nothing to put", ({ compose }) => {
    const composed = compose([section(LINES_PER_PAGE)], { content: { opening: () => [] } });

    expect(sectionAt(composed, 0).opening).toBeNull();
    expect(composed.pages).toHaveLength(1);
  });

  test("clears the leading lines of a column block before the opening", ({ compose }) => {
    const composition: NovelCompositionSettings = {
      ...SETTINGS.composition,
      offsets: { ...SETTINGS.composition.offsets, stage: { leading: 2, trailing: 0 } },
    };

    const composed = compose([section(1)], { settings: { ...SETTINGS, composition } });

    expect(openingAt(composed, 0).reserved).toEqual({ start: 2, end: 6 });
    const lines = sectionAt(composed, 0).composed.layout.pages[0]?.stages[0]?.lines;
    expect(lines?.findIndex(({ padding }) => padding !== true)).toBe(6);
  });

  test("names the author only when it differs from the author of an anthology", ({ compose }) => {
    const composed = compose([
      section(1, { title: "一" }),
      section(1, { title: "二", author: "佐藤" }),
    ]);

    const texts = composed.parts.map(({ opening }) =>
      opening?.lines.map(({ line }) => textOf(line)),
    );
    expect(texts).toEqual([["一"], ["二", "佐藤"]]);
  });

  test("centers a title page in the text area", ({ compose }) => {
    const composed = compose([{ kind: "title-page", back: "blank" }]);

    const { lines } = openingAt(composed, 0);
    const first = lines[0];
    const last = lines.at(-1);
    expect.assert(first !== undefined && last !== undefined);
    const { contentWidthMm, cellSizeMm } = composed.geometry;
    expect(first.blockOffsetEm).toBeCloseTo(
      contentWidthMm / cellSizeMm - last.blockOffsetEm - last.scale,
    );
  });
});

describe("running heads and folios", () => {
  test("shows the title of a single work on both sides except where it opens", ({ compose }) => {
    const composed = compose([
      { kind: "title-page", back: "blank" },
      section(LINES_PER_PAGE * 3 - 8),
    ]);

    expect(composed.pages.map(({ runningHead, folio }) => [runningHead, folio])).toEqual([
      [null, null],
      [null, null],
      [null, "3"],
      ["夜の図書館", "4"],
      ["夜の図書館", "5"],
    ]);
  });

  test("shows the section title with a different author on odd pages", ({ compose }) => {
    const composed = compose([
      section(LINES_PER_PAGE * 3 - 8, { title: "鍵", author: "佐藤" }),
      section(1, { title: "窓" }),
    ]);

    expect(composed.pages.map(({ runningHead }) => runningHead)).toEqual([
      null,
      "夜の図書館",
      "鍵（佐藤）",
      null,
    ]);
  });

  test("asks the callbacks about every page that is not blank", ({ compose }) => {
    const asked: string[] = [];

    const composed = compose([{ kind: "title-page", back: "blank" }, section(1)], {
      content: {
        runningHead: ({ part, page }) => {
          asked.push(`${part.kind}:${page.number}/${page.totalPages}:${page.side}`);
          return "";
        },
        folio: ({ page }) => `- ${page.number} -`,
      },
    });

    expect(asked).toEqual(["title-page:1/3:left", "section:3/3:left"]);
    expect(composed.pages.map(({ runningHead }) => runningHead)).toEqual([null, null, null]);
    expect(composed.pages.map(({ folio }) => folio)).toEqual(["- 1 -", null, "- 3 -"]);
  });
});

describe("recomposition", () => {
  test("keeps the pages before an edit", ({ compose }) => {
    const before = compose([section(LINES_PER_PAGE * 2)]);

    const after = compose([section(LINES_PER_PAGE * 2 + 1)]);

    expect(sectionAt(after, 0).composed.layout.pages[0]).toBe(
      sectionAt(before, 0).composed.layout.pages[0],
    );
  });

  test("keeps the lines reserved for the opening across threads", ({ compose }) => {
    const { composed } = sectionAt(compose([section(LINES_PER_PAGE)]), 0);

    const received = createManuscriptReceiver().receive(
      globalThis.structuredClone(createManuscriptSender().send(composed, null)),
    );

    expect(received).toEqual(composed);
  });
});

describe("failures", () => {
  const throws = () => {
    throw new Error("boom");
  };
  const cases: ReadonlyArray<
    Readonly<{ name: string; options: Options; title?: string; expected: object }>
  > = [
    ...(["opening", "runningHead", "folio"] as const).map((name) => ({
      name: `a ${name} callback that throws`,
      options: { content: { [name]: throws } },
      expected: { kind: "ContentThrew", content: name, part: 0 },
    })),
    {
      name: "an opening with an invalid scale",
      options: { content: { opening: () => [{ text: "題", scale: 0 }] } },
      expected: { kind: "InvalidOpening", part: 0 },
    },
    {
      name: "a title that does not fit in a page",
      options: {},
      title: "題".repeat(lineLengthEm * stagesPerPage * linesPerStage),
      expected: { kind: "OpeningTooLong", part: 0 },
    },
    {
      name: "an invalid page number",
      options: { settings: { ...SETTINGS, firstPageNumber: 0 } },
      expected: { kind: "InvalidSettings" },
    },
  ];

  test.for(cases)("reports $name", ({ options, title, expected }) => {
    const result = composeBook(book([section(1, title === undefined ? {} : { title })]), {
      composer: createBookComposer({ measurer: logicalRunMeasurer }),
      settings: SETTINGS,
      ...options,
    });

    expect.assert(!result.ok);
    expect(result.error).toMatchObject(expected);
    expect(ComposeBookError.describe(result.error)).not.toBe("");
  });
});
