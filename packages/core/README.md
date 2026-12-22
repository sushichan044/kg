# @sushichan044/kg-core

Parse, compose, and proofread Japanese manuscripts without a browser or React.

```sh
pnpm add @sushichan044/kg-core
```

## Parse, compose, and proofread

```ts
import {
  ComposeError,
  composeManuscript,
  NovelCompositionSettings,
  novelComposer,
  ParseError,
  parseManuscript,
  kakuyomuParser,
} from "@sushichan044/kg-core";
import {
  createDefaultProofreadingRules,
  ProofreadError,
  proofreadManuscript,
} from "@sushichan044/kg-core/lint";

const source = "吾輩は猫である。";
const parsed = parseManuscript(source, { parser: kakuyomuParser });
if (!parsed.ok) throw new Error(ParseError.describe(parsed.error));

const composed = composeManuscript(parsed.value, {
  composer: novelComposer,
  settings: NovelCompositionSettings.defaults,
});
if (!composed.ok) throw new Error(ComposeError.describe(composed.error));

const proofread = proofreadManuscript(composed.value, {
  rules: createDefaultProofreadingRules(),
});
if (!proofread.ok) throw new Error(ProofreadError.describe(proofread.error));

const diagnostics = [...parsed.warnings, ...proofread.value];
```

- `parseManuscript` reads plain text unless you pass `pixivParser` or
  `kakuyomuParser`.
- `parsed.value` holds the text and its annotations, such as ruby. Stop there if you
  do not need pages.
- `composed.value.layout.pages` holds the pages and lines, for your own renderer.
- Without a browser, character widths are estimated. To typeset with real font
  metrics and display the result, use
  [`@sushichan044/kg-viewer`](https://github.com/sushichan044/kg/blob/main/packages/viewer/README.md).

## Layout settings

`NovelCompositionSettings.defaults` is an A5 page in two columns. Use `forPaper` to
change the paper size:

```ts
const { defaults } = NovelCompositionSettings;

const a6 = NovelCompositionSettings.forPaper("a6", defaults);

const b5 = NovelCompositionSettings.forPaper("jis-b5", {
  ...defaults,
  flow: { lineLengthEm: 30, linesPerStage: 25, stagesPerPage: 2 },
  appearance: { ...defaults.appearance, fontSizeQ: 13, fontPreset: "genei-koburi" },
});
```

| Setting                 | Description                                                                  |
| ----------------------- | ---------------------------------------------------------------------------- |
| `appearance.paperSize`  | `"a4"`, `"a5"`, `"a6"`, `"jis-b5"`, `"jis-b6"`, or `"shinsho"`               |
| `appearance.fontPreset` | `"mincho"` (Rin Mincho) or `"genei-koburi"` (GenEi Koburi Mincho)            |
| `appearance.fontSizeQ`  | Font size in Q (1Q = 0.25 mm)                                                |
| `flow`                  | Characters per line, lines per column block (段), and column blocks per page |
| `page`                  | Margins and gaps in millimeters                                              |
| `offsets`               | Blank lines kept before and after the document, each page, and each block    |

A5 and A6 have a fixed `flow`, `page`, and `fontSizeQ`. On other sizes, `forPaper`
centers the text on the page. `composeManuscript` returns an error if the text area
and the margins do not add up to the paper size.

## Compose a book

`composeBook` puts manuscripts together into a book:

```ts
import { BookSettings, composeBook, ComposeBookError } from "@sushichan044/kg-core";
import { createBookComposer, logicalRunMeasurer } from "@sushichan044/kg-core/plugin";

const composed = composeBook(
  {
    title: "夜の図書館",
    author: "山田太郎",
    parts: [
      { kind: "title-page", back: "blank" },
      { kind: "section", manuscript: parsed.value },
    ],
  },
  {
    composer: createBookComposer({ measurer: logicalRunMeasurer }),
    settings: BookSettings.defaults,
  },
);
if (!composed.ok) throw new Error(ComposeBookError.describe(composed.error));
```

`composed.value.pages` holds the pages in order. Odd pages are on the left.

- A title page (扉) always starts on an odd page. `back` puts a blank page or the next
  part behind it.
- A section always starts on a new page. `title` and `author` of a title page or a
  section default to those of the book. With more than one section, a section
  without `title` has no title.

| Setting           | Description                                                               |
| ----------------- | ------------------------------------------------------------------------- |
| `composition`     | The [layout settings](#layout-settings) of every page                     |
| `sectionStart`    | `"next-page"`, or `"next-odd-page"` to start every section on an odd page |
| `firstPageNumber` | Number of the first page. An even number puts the first page on the right |

To change the text around the body, pass callbacks as `content`. Each one replaces
the default in `BookContent.defaults`:

```ts
const content: BookContent = {
  // Return null for no running head or no page number
  runningHead: ({ book, page }) => (page.side === "right" ? book.title : null),
  folio: (context) => {
    const folio = BookContent.defaults.folio(context);
    return folio === null ? null : `- ${folio} -`;
  },
  // Return [] to start with the body
  opening: ({ part }) => [{ text: part.title, scale: 1.5, align: "center" }],
};
```

- `opening` decides the lines on title pages and at the start of each section. `scale`
  is relative to the body text.
- `runningHead` and `folio` are not called for blank pages.

## Entry points

- `@sushichan044/kg-core`: parse, compose, and configure.
- `@sushichan044/kg-core/lint`: proofread.
- `@sushichan044/kg-core/plugin`: write your own parser, composer, or measurer.
- `@sushichan044/kg-core/transfer`: send a composed manuscript between threads. After
  an edit, only the changed paragraphs are sent. For a book, it also has the steps
  that call your callbacks, to run outside the typesetting thread.

A composer reuses the lines of paragraphs that did not change since its last call.
When you compose the same manuscript repeatedly, keep one composer instead of
creating it each time. A measurer must return the same result for the same request.

## License

MIT. Bundled software keeps [its own licenses](https://github.com/sushichan044/kg/blob/main/packages/core/THIRD-PARTY-LICENSES.txt).
