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
import { ProofreadError, proofreadManuscript, recommended } from "@sushichan044/kg-core/lint";

const source = "吾輩は猫である。";
const parsed = parseManuscript(source, { parser: kakuyomuParser });
if (!parsed.ok) throw new Error(ParseError.describe(parsed.error));

const composed = composeManuscript(parsed.value, {
  composer: novelComposer,
  settings: NovelCompositionSettings.defaults,
});
if (!composed.ok) throw new Error(ComposeError.describe(composed.error));

const proofread = proofreadManuscript(composed.value, recommended);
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
| `frames`                | Text placed on the page apart from the manuscript, such as a title. Optional |

On A5 and A6, `forPaper` uses a set `flow`, `page`, and `fontSizeQ`. On other sizes, it
centers the text on the page. `composeManuscript` returns an error if the text area
and the margins do not add up to the paper size.

To choose the margins yourself, use `forMargins`. The characters per line, the lines, the
column blocks, and the font size stay as they are in the settings:

```ts
const margins = { topMm: 10, bottomMm: 10, innerMm: 15, outerMm: 10 };

const placed = NovelCompositionSettings.forMargins(margins, defaults);

if (placed.ok) {
  placed.value.flow; // { lineLengthEm: 27, linesPerStage: 23, stagesPerPage: 2 }
} else if (placed.error.kind === "PageOverflow") {
  placed.error.widthMm; // how much room is missing across the page, or 0
}
```

- The margins are measured from the edge of the finished page. A bleed is added outside it on
  export and does not change them. Ruby and hanging punctuation can extend into the margins.
- The gaps between lines and column blocks stretch or shrink to fill the area inside the
  margins. To set them, pass `linePitchQ`, the distance
  from the center of one line to the next in Q, and `stageGapMm`. What is left then widens the bottom
  and outer margins. With one column block, the bottom margin takes the remaining height.
- `value.page` holds the margins and gaps actually used.
- If the text does not fit, you get an error, and nothing is shrunk to make it fit.

`fillMargins` takes the same arguments, but picks the characters per line and the lines that
fill the area. Here it gives 28 characters and 24 lines.

### Text frames

A text frame puts vertical text on the first page, apart from the manuscript. For a title and an
author, `ManuscriptCredits.place(settings, { title, author })` returns settings with the frames
and the blank lines already set. To place text yourself:

```ts
const settings: NovelCompositionSettings = {
  ...defaults,
  offsets: { ...defaults.offsets, document: { leading: 4, trailing: 0 } },
  frames: [
    {
      page: "first",
      text: "吾輩は猫である",
      rightMm: 0,
      topMm: 0,
      widthMm: 10,
      heightMm: 80,
      fontSizeQ: 18,
      linePitchQ: 24,
    },
  ],
};
```

| Field                 | Description                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `page`                | `"first"`                                                                                                        |
| `text`                | Plain text. It folds at the height of the frame, and a line break starts a new line                              |
| `rightMm`, `topMm`    | Distance from the top right corner of the text area to that of the frame. Negative values reach into the margins |
| `widthMm`, `heightMm` | Size of the frame. It must hold at least one character                                                           |
| `fontSizeQ`           | Font size in Q. The font is the one in `appearance`                                                              |
| `linePitchQ`          | Distance from the center of one line to the next in Q                                                            |
| `align`               | Place lines at the `"start"` (top), `"center"`, or `"end"` (bottom) of the frame. Default: `"start"`             |

- The manuscript does not flow around a frame. Leave room for it with `offsets`.
- `layout.frames` holds the typeset frames in the same order. `overflows` is `true` when the
  lines do not fit in the width. They are still drawn.

## Proofreading

A config names the rules to run, in the same form as ESLint and Oxlint. Each rule takes
`"off"`, `"warn"`, or `"error"`, or `[severity, options]`. Rules you do not name do not
run, so start from `recommended`:

```ts
import { defineConfig, proofreadManuscript, recommended } from "@sushichan044/kg-core/lint";

const config = defineConfig({
  rules: {
    ...recommended.rules,
    "kg/dash": ["error", { preferred: "—" }],
    "kg/max-arabic-numeral-digits": "off",
    "kg/consistent-numeral-width": "warn",
  },
});

const proofread = proofreadManuscript(parsed.value, config);
```

`defineConfig` checks rule names and options with types. A config without your own rules
is plain JSON, so you can store it or send it to a worker.

| Rule                                     | Recommended | Fix  | What it reports, and its options                                                            |
| ---------------------------------------- | ----------- | ---- | ------------------------------------------------------------------------------------------- |
| `kg/paragraph-opening`                   | error       | 🔧💡 | A paragraph without a one-character indent, except headings. `openingBrackets`              |
| `kg/punctuation-before-closing-quote`    | error       | 🔧   | `。` or `、` before a closing bracket                                                       |
| `kg/space-after-question-or-exclamation` | error       | 🔧   | No full-width space after `！` or `？`. `additionalSentenceEndingMarks`                     |
| `kg/even-ellipsis`                       | error       | 🔧   | An odd number of `…`                                                                        |
| `kg/dash`                                | error       | 🔧   | An odd number of dashes, or a different dash. `preferred`: `"―"` (default), `"—"`, or `"─"` |
| `kg/ellipsis-character`                  | error       | 🔧   | `...` or `⋯` instead of `…`                                                                 |
| `kg/no-consecutive-punctuation`          | error       | 💡   | `。。` or `、、`                                                                            |
| `kg/no-consecutive-interpunct`           | error       | 🔧💡 | `・・`                                                                                      |
| `kg/minus-before-number`                 | error       |      | `−` without a number after it                                                               |
| `kg/max-arabic-numeral-digits`           | error       |      | A long number in Arabic numerals. `maxDigits`: `2` by default                               |
| `kg/fullwidth-japanese-punctuation`      | error       | 🔧   | Half-width `｡`, or `!` next to Japanese                                                     |
| `kg/no-halfwidth-near-japanese`          | warn        | 💡   | Half-width `(`, `,`, or `.` next to Japanese                                                |
| `kg/variant-character`                   | error       |      | A variant character that not every environment shows                                        |
| `kg/consistent-numeral-width`            |             |      | Both half-width and full-width numerals                                                     |
| `kg/consistent-latin-width`              |             |      | Both half-width and full-width letters                                                      |
| `kg/consistent-kanji-opening`            |             |      | A word written both in kanji and in kana. `pairs`: `{ closed, opened }[]`                   |

To let authors change the rules, save the `rules` they chose and read them back with
`restoreRules(saved)`. It drops entries that this version of kg cannot use.

### Fix automatically

```ts
import { fixManuscript, recommended } from "@sushichan044/kg-core/lint";

const fixed = fixManuscript(source, recommended, { parser: kakuyomuParser });
if (fixed.ok) {
  fixed.value.source; // the fixed text
  fixed.value.diagnostics; // what is left for the author
}
```

- 🔧 A diagnostic with `fix` is safe to fix without asking. `fixManuscript` applies these,
  and proofreads again until none is left.
- 💡 A diagnostic with `suggestion` depends on the context, such as an indent before a line
  that may be a heading. Show it to the author, who decides.

Both are `{ range, text }`: replace `range` of the source with `text`. Notation such as
ruby stays intact. A line of symbols only, such as `―――`, may be a scene break, so it gets a
suggestion instead of a fix. To apply the `fix` of diagnostics you already have, use
`applyFixes(source, diagnostics)`.

### Write your own rule

Register rules under a namespace in `plugins`, and name them `namespace/rule`:

```ts
import { defineConfig, defineRule, recommended } from "@sushichan044/kg-core/lint";
import * as v from "valibot";

const maxLength = defineRule({
  kind: "parsed", // or "composed", to inspect the pages and lines
  meta: {
    description: "Keep the manuscript short",
    messages: { tooLong: "{{ max }}字を超えています" },
    optionsSchema: v.optional(v.strictObject({ max: v.optional(v.number(), 10_000) }), {}),
  },
  check: ({ graphemes }, { options, report }) => {
    const over = graphemes[options.max];
    if (over === undefined) return;
    report({ range: over.range, messageId: "tooLong", data: { max: options.max } });
  },
});

const config = defineConfig({
  plugins: { novel: { rules: { "max-length": maxLength } } },
  rules: { ...recommended.rules, "novel/max-length": ["warn", { max: 8000 }] },
});
```

To offer an edit, add `fix` or `suggest` to the report, such as
`fix: (fixer) => fixer.replace(range, "……")`. The fixer also has `remove`,
`insertBefore`, and `insertAfter`.

## Entry points

- `@sushichan044/kg-core`: parse, compose, and configure.
- `@sushichan044/kg-core/lint`: proofread, fix, and write your own rules.
- `@sushichan044/kg-core/plugin`: write your own parser, composer, or measurer.
- `@sushichan044/kg-core/transfer`: send a composed manuscript between threads. After
  an edit, only the changed paragraphs are sent.

A composer reuses the lines of paragraphs that did not change since its last call.
When you compose the same manuscript repeatedly, keep one composer instead of
creating it each time. A measurer must return the same result for the same request.

## License

MIT. Bundled software keeps [its own licenses](https://github.com/sushichan044/kg/blob/main/packages/core/THIRD-PARTY-LICENSES.txt).
