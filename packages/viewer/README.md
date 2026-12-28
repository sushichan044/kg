# @sushichan044/kg-viewer

React components that typeset and display Japanese novels in vertical writing.

```sh
pnpm add @sushichan044/kg-core @sushichan044/kg-viewer react react-dom
```

## Quick start

Create a worker file. Typesetting runs there, so typing stays responsive.

```ts
// kg.worker.ts
import "@sushichan044/kg-viewer/worker";
```

Pass the manuscript to `useManuscript`, and its output to the components:

```tsx
import { NovelCompositionSettings } from "@sushichan044/kg-core";
import { DiagnosticList, NovelViewer, useManuscript } from "@sushichan044/kg-viewer";

import "@sushichan044/kg-viewer/styles.css";

const createWorker = () =>
  new Worker(new URL("./kg.worker.ts", import.meta.url), { type: "module" });

const settings = NovelCompositionSettings.defaults;

export function Preview({ source }: { source: string }) {
  const { output } = useManuscript({
    source,
    notation: "kakuyomu", // or "pixiv"
    settings,
    worker: createWorker,
  });

  return (
    <>
      <div className="preview" style={{ height: "80dvh" }}>
        <NovelViewer
          composed={output?.composed ?? null}
          settings={settings}
          typography={output?.typography}
          diagnostics={output?.diagnostics}
        />
      </div>
      {output && <DiagnosticList diagnostics={output.diagnostics} />}
    </>
  );
}
```

`output` is `null` until the first result. `NovelViewer` then shows a blank page in the
paper size of `settings`. An empty manuscript is a blank page too.

Pass `source` on every edit, without a debounce. `useManuscript` skips outdated input itself,
and with a long manuscript, a state update from a timer can wait until every page is drawn.

`NovelViewer` fills the height of its parent, so give the parent a height.

With Vite, add this to `vite.config.ts`:

```ts
export default defineConfig({
  worker: { format: "es" },
  optimizeDeps: {
    exclude: ["@sushichan044/kg-viewer", "harfbuzzjs"],
    include: ["react/compiler-runtime", "@sushichan044/kg-viewer > @base-ui/react/tooltip"],
  },
});
```

## Connect your TipTap editor

If your app edits manuscripts with [TipTap](https://tiptap.dev), add `ManuscriptKit`
to your editor from `@sushichan044/kg-viewer/tiptap`. The editor, its other
extensions, and its look stay yours. The kit adds these extensions:

| Extension               | What it adds                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------- |
| `PlainText`             | Treats the content as plain text, one paragraph a line. [Why it is needed](#plain-text) |
| `ManuscriptUpdate`      | Reports the text for `useManuscript` on each edit, but not during IME composition       |
| `ManuscriptDiagnostics` | Highlights the diagnostics of each `useManuscript` result in the text                   |
| `LineNumbers`           | Shows line numbers, and stresses the one at the caret                                   |
| `ParagraphIndent`       | Indents a new paragraph with a full-width space, except before an opening bracket       |
| `ManuscriptNotation`    | Helps type ruby and emphasis dots. [Keys](#ruby-and-emphasis)                           |

Give each one its options under its name, or `false` to leave it out. You can also add
the extensions one by one instead of the kit.

```tsx
import { NovelCompositionSettings } from "@sushichan044/kg-core";
import { DiagnosticPopover, NovelViewer, useManuscript } from "@sushichan044/kg-viewer";
import { ManuscriptKit, toManuscriptContent } from "@sushichan044/kg-viewer/tiptap";
import type { HoveredDiagnostics } from "@sushichan044/kg-viewer/tiptap";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";

const settings = NovelCompositionSettings.defaults;

function Workspace({ initialSource }: { initialSource: string }) {
  const [source, setSource] = useState(initialSource);
  const [hovered, setHovered] = useState<HoveredDiagnostics | null>(null);
  const { output, results } = useManuscript({
    source,
    notation: "kakuyomu",
    settings,
    worker: createWorker, // from the quick start
  });
  const editor = useEditor({
    extensions: [
      StarterKit,
      ManuscriptKit.configure({
        manuscriptUpdate: { onSourceChange: setSource },
        manuscriptDiagnostics: { results, onHover: setHovered },
      }),
    ],
    content: toManuscriptContent(initialSource),
  });

  return (
    <>
      <EditorContent editor={editor} />
      {hovered && <DiagnosticPopover {...hovered} onClose={() => setHovered(null)} />}
      <NovelViewer
        composed={output?.composed ?? null}
        settings={settings}
        typography={output?.typography}
        diagnostics={output?.diagnostics}
        onDiagnosticSelect={({ id }) =>
          editor?.chain().focus().selectManuscriptDiagnostic(id).run()
        }
      />
    </>
  );
}
```

With Vite, also pre-bundle the extensions together with TipTap. Otherwise the
development server loads ProseMirror twice and the editor fails to start:

```ts
optimizeDeps: {
  exclude: ["@sushichan044/kg-viewer", "harfbuzzjs"],
  include: [
    "react/compiler-runtime",
    "@sushichan044/kg-viewer > @base-ui/react/tooltip",
    "@sushichan044/kg-viewer/tiptap",
    "@tiptap/react",
    "@tiptap/starter-kit",
  ],
},
```

See [TipTap extensions](#tiptap-extensions) for the commands and helpers.

### Follow the caret

Pass the caret to the viewer, and the preview moves to the text being written:

```tsx
const viewerRef = useRef<NovelViewHandle>(null);

ManuscriptKit.configure({
  manuscriptUpdate: {
    onSourceChange: setSource,
    onCaretChange: (caret) => viewerRef.current?.scrollToSource(caret),
  },
});
```

The preview does not move while the caret's line is in view. After an edit, it moves
once the edited text has been composed.

### Plain text

A manuscript is plain text: each line is a paragraph, and blank lines matter. TipTap
is made for rich text, so by default it changes what you write:

| When you | TipTap alone                                                 | With `PlainText`                      |
| -------- | ------------------------------------------------------------ | ------------------------------------- |
| Type     | Turns `- ` into a list, `# ` into a heading, and so on       | Keeps the symbols                     |
| Copy     | Adds a blank line between paragraphs, and includes the HTML  | Copies the lines as they are, as text |
| Paste    | Reads any number of line breaks in a row as one, and formats | Keeps every line, without formatting  |

- Shift+Enter and Ctrl+Enter also start a new paragraph, because a line is a paragraph.
- To keep an input or paste rule of your own, name its extension in TipTap's
  `enableInputRules` or `enablePasteRules`, such as `enableInputRules: ["ruby"]`.
- `PlainText` does not remove commands and shortcuts, such as bold in `StarterKit`.
  To leave them out, use only the `Document`, `Paragraph`, `Text`, and `UndoRedo`
  extensions of TipTap instead of `StarterKit`.

### Ruby and emphasis

`ManuscriptNotation` writes the notation into the text, so the preview shows it.
TipTap's own ruby extension keeps the reading outside the text, where the preview
cannot read it.

| Key                                         | What it does                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `Ctrl+Alt+R` (`Cmd+Option+R`)               | Puts ruby on the selection, or on the kanji at the caret. Inside ruby, selects the reading |
| `Ctrl+Alt+B` (`Cmd+Option+B`)               | Puts emphasis dots on the selection, or removes them                                       |
| `Tab`, `Shift+Tab`                          | Moves between the base text and the reading. `Tab` in the reading moves past the notation  |
| `Enter` at the end of a reading or emphasis | Moves past the notation instead of breaking it                                             |
| `←`, `→`                                    | Steps over a marker such as `[[rb:` at once                                                |
| `Backspace` in an empty reading             | Removes the notation and keeps the base text                                               |

For example, with the caret after `山脈`, press `Ctrl+Alt+R`, type `さんみゃく`, and
press `Enter`. The text becomes `｜山脈《さんみゃく》`, and you can go on writing.

```ts
ManuscriptKit.configure({
  manuscriptNotation: {
    notation: "pixiv", // default: "kakuyomu"
    shortcuts: { ruby: "Mod-Shift-y", emphasis: null }, // null for no key
    dimMarkers: true, // show markers such as `｜` and `《` in a muted color
  },
});

editor.commands.setManuscriptNotation("kakuyomu"); // to switch later
```

### Show spaces

Use TipTap's own `@tiptap/extension-invisible-characters`. It does not mark full-width
spaces by default, so add them:

```ts
import {
  InvisibleCharacter,
  InvisibleCharacters,
  SpaceCharacter,
} from "@tiptap/extension-invisible-characters";

InvisibleCharacters.configure({
  builders: [
    new SpaceCharacter(),
    new InvisibleCharacter({ type: "full-width-space", predicate: (text) => text === "　" }),
  ],
});
```

```css
.tiptap-invisible-character--full-width-space::before {
  content: "□";
}
```

### Fix diagnostics

`ManuscriptDiagnostics` can apply the edit a diagnostic offers. Pass `onFix` to show the
button in the popover or the list:

```tsx
const fix = ({ id }: ManuscriptDiagnostic) =>
  editor?.chain().focus().fixManuscriptDiagnostic(id).run();

<DiagnosticPopover {...hovered} onFix={fix} />
<DiagnosticList diagnostics={output.diagnostics} onFix={fix} />
```

To fix everything that is safe to fix at once, pass `onFixAll` to the list. The command uses
the notation and the rules of `useManuscript`, so pass its `results` to
`ManuscriptDiagnostics`. One undo restores the text:

```tsx
<DiagnosticList
  diagnostics={output.diagnostics}
  onFix={fix}
  onFixAll={() => editor?.chain().focus().fixAllManuscriptDiagnostics().run()}
/>
```

### Choose the proofreading rules

`ProofreadingRules` is a form for the built-in rules. It holds only the changes from
`recommended`, so spread both into `proofreading`:

```tsx
import { recommended, restoreRules } from "@sushichan044/kg-core/lint";

const [rules, setRules] = useState(() => restoreRules(JSON.parse(saved)));
const manuscript = useManuscript({
  ...input,
  proofreading: { rules: { ...recommended.rules, ...rules } },
});

<ProofreadingRules rules={rules} onChange={setRules} />;
```

`restoreRules` drops saved entries that this version of kg cannot use.

### Add a title and an author

`CreditFields` is a form for the title and the author. `ManuscriptCredits.place` puts them on
the first page of the preview and of every exported file:

```tsx
import { ManuscriptCredits } from "@sushichan044/kg-core";
import { CreditFields } from "@sushichan044/kg-viewer";

const [credits, setCredits] = useState<ManuscriptCredits>(ManuscriptCredits.none);
const { output } = useManuscript({
  ...input,
  settings: ManuscriptCredits.place(settings, credits),
});

<CreditFields
  credits={credits}
  onChange={setCredits}
  overflows={output?.composed.layout.frames.some(({ overflows }) => overflows)}
/>;
```

### Export to a file

`ExportDialog` lets the writer choose PDF, PNG, or BMP, follow the progress, and stop. It
downloads one PDF, a ZIP of every page with its alternative text, or the visible page:

```tsx
import { ExportDialog, ExportSettings } from "@sushichan044/kg-viewer/export-dialog";

const [open, setOpen] = useState(false);
const [settings, setSettings] = useState<ExportSettings>(ExportSettings.defaults);

<ExportDialog
  open={open}
  onOpenChange={setOpen}
  output={pending || failure !== null ? null : output} // from useManuscript
  page={visiblePage}
  settings={settings}
  onSettingsChange={setSettings}
  title="吾輩は猫である"
  fileName={() => "wagahai"}
/>;
```

With Vite, add `"@sushichan044/kg-viewer > @base-ui/react/dialog"` to `optimizeDeps.include`.

The export code loads when the first export starts. To build your own screen, call
[`exportManuscript`](#exportmanuscript).

## Change the look

Page layout and page appearance are set in different places:

| To change                                               | Use                                                                                                                   |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Paper size, margins, font, font size, characters a line | [`settings`](https://github.com/sushichan044/kg/blob/main/packages/core/README.md#layout-settings) of `useManuscript` |
| Zoom, grid, facing pages                                | Props of [`NovelViewer`](#novelviewer)                                                                                |
| Colors, shadows, space around pages                     | CSS, as described below                                                                                               |

Do not change fonts, font sizes, or the size of page elements in CSS. Line breaks
are calculated from `settings`, so the text would no longer fit.

### CSS variables

Set these on `:root` or on any element around the components. `ExportDialog` is drawn in
`body`, so it reads them only from `:root` or `body`:

| Variable             | Default                                             | Applies to                                                     |
| -------------------- | --------------------------------------------------- | -------------------------------------------------------------- |
| `--kgv-surface`      | `#fff`                                              | Background around the pages                                    |
| `--kgv-padding`      | `2rem`                                              | Space between the viewer's edge and the pages                  |
| `--kgv-page-gap`     | `2rem`                                              | Space between pages                                            |
| `--kgv-paper`        | `#fff`                                              | Page background                                                |
| `--kgv-text`         | `#000`                                              | Page text                                                      |
| `--kgv-page-shadow`  | `0 1px 4px rgb(0 0 0 / 15%)`                        | Page `box-shadow`                                              |
| `--kgv-grid`         | `rgb(0 174 204 / 30%)`                              | Grid line color                                                |
| `--kgv-grid-width`   | `1px`                                               | Grid line width                                                |
| `--kgv-diagnostic`   | `#c94d54`                                           | Highlight on text with a diagnostic                            |
| `--kgv-panel`        | `#fff`                                              | Background of popovers, dialogs, and buttons                   |
| `--kgv-panel-text`   | `#000`                                              | Text of popovers, dialogs, and buttons                         |
| `--kgv-focus`        | `#738299`                                           | Focus ring and selected diagnostic                             |
| `--kgv-editor-muted` | `color-mix(in srgb, currentColor 45%, transparent)` | Line numbers and dimmed notation markers in your TipTap editor |

For example, a dark preview:

```css
.preview {
  --kgv-surface: #18181b;
  --kgv-paper: #27272a;
  --kgv-text: #f4f4f5;
  --kgv-panel: #3f3f46;
  --kgv-panel-text: #f4f4f5;
}

.preview .kgv-viewer {
  color-scheme: dark;
}
```

### Classes

For anything else, load your CSS after `styles.css` and select these classes. One
class is enough to override a default color, border, or shadow.

| Class                                                       | Element                                                                             | Attributes to select on                                                                        |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `.kgv-viewer`                                               | Viewer root                                                                         |                                                                                                |
| `.kgv-viewport`                                             | Scroll container                                                                    |                                                                                                |
| `.kgv-page`                                                 | Page                                                                                | `data-page-index` (from 0), `data-page-side="left"` or `"right"`                               |
| `.kgv-folio`                                                | Page number                                                                         |                                                                                                |
| `.kgv-stage`                                                | Column block (段) in a page                                                         |                                                                                                |
| `.kgv-line`                                                 | Line                                                                                |                                                                                                |
| `.kgv-cell`                                                 | Character                                                                           | `data-diagnostic`, `data-diagnostic-active`, `data-diagnostic-severity="warning"` or `"error"` |
| `.kgv-diagnostic-popover`                                   | Popover on highlighted text                                                         |                                                                                                |
| `.kgv-diagnostics`                                          | `DiagnosticList`                                                                    |                                                                                                |
| `.kgv-diagnostic-item`                                      | Item in the list                                                                    | `data-diagnostic-severity`                                                                     |
| `.kgv-diagnostic-location`, `.kgv-diagnostic-description`   | Position and message                                                                |                                                                                                |
| `.kgv-diagnostic-jump`                                      | Position in a list item, when `onSelect` is passed                                  | `aria-current="true"` when selected                                                            |
| `.kgv-diagnostic-fix`                                       | Button that fixes a diagnostic, in a list item or popover                           |                                                                                                |
| `.kgv-diagnostic-fix-all`                                   | Button that fixes everything, above the list                                        |                                                                                                |
| `.kgv-rules`, `.kgv-rule`, `.kgv-rule-option`               | `ProofreadingRules`, a rule in it, and the option of a rule                         |                                                                                                |
| `.kgv-credits`, `.kgv-credit`                               | `CreditFields` and a field in it                                                    |                                                                                                |
| `.kgv-export`, `.kgv-export-backdrop`                       | `ExportDialog` and what covers the page behind it                                   |                                                                                                |
| `.kgv-export-choice`                                        | Choice in the dialog                                                                |                                                                                                |
| `.kgv-export-start`, `.kgv-export-close`, `.kgv-export-alt` | Buttons in the dialog                                                               | `aria-disabled="true"` on `.kgv-export-start`                                                  |
| `.kgv-export-status`                                        | Progress and result of the export                                                   | `data-failed`                                                                                  |
| `.kgv-diagnostics-empty`                                    | `emptyMessage` of the list                                                          |                                                                                                |
| `.kgv-editor-diagnostic`                                    | Highlighted text in your TipTap editor                                              | `data-diagnostic-severity`                                                                     |
| `.kgv-editor-point`                                         | The same highlight where there is no text                                           | `data-diagnostic-severity`                                                                     |
| `.kgv-editor-lines`                                         | Your TipTap editor with `LineNumbers`. Its `padding-inline-start` holds the numbers |                                                                                                |
| `.kgv-editor-active-line`                                   | Line at the caret, with `LineNumbers`                                               |                                                                                                |
| `.kgv-editor-notation`                                      | Notation marker, with `dimMarkers`                                                  |                                                                                                |

For example, a different highlight for errors, in the viewer and in your TipTap
editor:

```css
[data-diagnostic-severity="error"] {
  --kgv-diagnostic: #d00;
}
```

To draw something that lines up with the text, read `--kgv-cell-size` (one
character), `--kgv-line-gap`, `--kgv-manuscript-font`, `--kgv-font-features`, and
`--kgv-font-synthesis` inside a page. The viewer sets them, so do not override them.

Other `kgv-` classes and variables are internal and can change in any release.

### Write your own theme

`styles.css` is `structural.css` (layout) plus `theme.css` (the default look). To
start without the default look, import only
`@sushichan044/kg-viewer/structural.css`. The color variables belong to the theme
and have no effect without it.

## API

### `useManuscript`

Takes `source`, `notation`, `settings`, `worker`, and `proofreading`, and returns:

| Field     | Value                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| `output`  | The last successful result: `composed`, `typography`, `diagnostics`, and `proofreadFailure`. `null` at first. |
| `pending` | `true` while `output` is older than the current input.                                                        |
| `failure` | Why the current input failed, or `null`. `ManuscriptFailure.describe(failure)` returns a message.             |
| `retry`   | Processes the current input again.                                                                            |
| `results` | The same results as a store, for code outside React such as [`ManuscriptDiagnostics`](#tiptap-extensions).    |

- While new input is processed or after it fails, `output` keeps the previous
  result, so the preview does not disappear.
- If input changes faster than it can be processed, only the latest is processed.
- `proofreadFailure` is set when only proofreading failed. The rest of `output` is
  still valid.
- `proofreading` is a
  [config](https://github.com/sushichan044/kg/blob/main/packages/core/README.md#proofreading)
  with built-in rules only, such as
  `{ rules: { ...recommended.rules, "kg/dash": "off" } }`. Without it, `recommended` is used.
- `worker` accepts a function or a `Worker`. With a function, a crashed worker is
  replaced on the next request. With a `Worker`, you must pass a new one.
- Without `worker`, the same work runs on the main thread and blocks input while a
  long manuscript is processed.

- Only the paragraphs that changed are typeset again. In Chromium, a one-paragraph
  edit to a 100,000-character manuscript appears in about 0.3 seconds.

### `NovelViewer`

Pages near the visible one are drawn at once, and the rest shortly after, nearest
first. A page that is not drawn yet has `aria-busy="true"`. To capture pages as
images, use [`exportPageImages`](#exportpageimages).

Only `composed` is required.

| Prop                 | Description                                                                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `composed`           | The typeset manuscript, or `null` for a blank page                                                                                                             |
| `settings`           | Layout settings of the blank page. Defaults to `NovelCompositionSettings.defaults`                                                                             |
| `typography`         | The fonts used to typeset it. See [below](#display-a-manuscript-composed-elsewhere)                                                                            |
| `diagnostics`        | Diagnostics to highlight                                                                                                                                       |
| `onFixAll`           | Adds a button above the list while something is safe to fix                                                                                                    |
| `activeDiagnosticId` | The selected diagnostic. The viewer scrolls to it                                                                                                              |
| `onDiagnosticSelect` | Called when a highlight's button is pressed                                                                                                                    |
| `showGrid`           | Draw grid lines. Default: `true`                                                                                                                               |
| `spread`             | Show facing pages. Default: `false`                                                                                                                            |
| `startPageSide`      | Side of the first page, `"left"` or `"right"`. Default: `"right"`                                                                                              |
| `showPageNumber`     | Draw page numbers. Default: `true`                                                                                                                             |
| `startPageNumber`    | Number of the first page. Default: `1`                                                                                                                         |
| `fit`                | Keep the zoom at a value that shows a whole page. Default: `false`                                                                                             |
| `zoom`               | Control the zoom: `{ value, min, max, step, onChange }`, in percent. The page being read stays in view when it changes. `step` rounds the zoom chosen by `fit` |
| `onViewEvent`        | Called with `{ kind: "visible-page.change", page }` on scroll                                                                                                  |
| `ariaLabel`          | Accessible name                                                                                                                                                |
| `className`          | Class added to `.kgv-viewer`                                                                                                                                   |
| `ref`                | `scrollToPage(index)`, `scrollToDiagnostic(id)`, `scrollToSource({ source, offset })`, and `getVisiblePage()`                                                  |

### `ManuscriptPage`

Draws one page at once, without scrolling, zoom, or a shadow. To save pages as images,
use [`exportPageImages`](#exportpageimages), which draws them for you.

| Prop              | Description                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `composed`        | The whole typeset manuscript. The page number and the margins follow from the page in it |
| `typography`      | The fonts used to typeset it                                                             |
| `index`           | The page to draw, from 0. Nothing is drawn if there is no such page                      |
| `startPageSide`   | Side of the first page, `"left"` or `"right"`. Default: `"right"`                        |
| `showPageNumber`  | Draw the page number. Default: `true`                                                    |
| `startPageNumber` | Number of the first page of the manuscript. Default: `1`                                 |
| `showGrid`        | Draw grid lines. Default: `true`                                                         |
| `bleedMm`         | Bleed added outside the finished size on all sides. Default: `0`                         |
| `ref`             | The element of the paper, including the bleed                                            |

### `ExportDialog`

Imported from `@sushichan044/kg-viewer/export-dialog`.

| Prop                                                 | Description                                                                                         |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `open`, `onOpenChange`                               | Whether the dialog is open. It does not close during an export. Required                            |
| `output`                                             | `output` of `useManuscript`, or `null` while it does not match the manuscript. Required             |
| `page`                                               | The visible page, from 0. Required                                                                  |
| `settings`, `onSettingsChange`                       | `{ format, bleedMm }`. `ExportSettings` has the `defaults` and the values you can restore. Required |
| `title`                                              | The title written in a PDF. Required                                                                |
| `fileName`                                           | Returns the file name without an extension. Called when the export ends. Required                   |
| `startPageSide`, `showPageNumber`, `startPageNumber` | The same values as in `NovelViewer`                                                                 |

### `CreditFields`

| Prop        | Description                                                     |
| ----------- | --------------------------------------------------------------- |
| `credits`   | `{ title, author }`. Required                                   |
| `onChange`  | Called with the new credits. Required                           |
| `overflows` | Shows that the text does not fit on its lines. Default: `false` |
| `className` | Class added to the fields                                       |

### `exportManuscript`

What `ExportDialog` runs. Imported from `@sushichan044/kg-viewer/export`.

```ts
const exported = await exportManuscript({ composed, typography, format: "png", page: null, title });
if (exported.ok) save(exported.value.file, `novel${exported.value.suffix}`); // novel.zip
else show(PdfExportError.describe(exported.error));
```

`page` is one page to export as an image, or `null` for a ZIP of every page. A PDF always has
every page. `onProgress` is called with the finished and total number of images. The other options
are those of `exportPageImages`.

### `exportPageImages`

Turns pages into PNG or BMP files at 600 dpi, ready for printing. Imported from
`@sushichan044/kg-viewer/export`, so an app that does not export images does not load it.
The images are encoded in a worker that it creates itself.

```ts
import { exportPageImages } from "@sushichan044/kg-viewer/export";

const { composed, typography } = output; // from useManuscript

for await (const { index, bytes } of exportPageImages({ composed, typography })) {
  files.push(new File([bytes], `${index + 1}.png`, { type: "image/png" }));
  showProgress(files.length, composed.layout.pages.length);
}
```

It draws a page only when the loop asks for it, outside the visible area of the document.
Leaving the loop stops the export. A BMP is not compressed, so an A5 page takes about 2 MB in
monochrome and 17 MB in grayscale. Naming the files and putting them in a ZIP is up to you.
An error has a message in Japanese that you can show to the user.

| Option            | Description                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `composed`        | The whole typeset manuscript. Required                                                                                                                                         |
| `typography`      | The fonts used to typeset it. Required                                                                                                                                         |
| `pages`           | The pages to export, from 0. Default: every page                                                                                                                               |
| `startPageSide`   | Side of the first page, `"left"` or `"right"`. Default: `"right"`                                                                                                              |
| `showPageNumber`  | Draw page numbers. Default: `true`                                                                                                                                             |
| `startPageNumber` | Number of the first page of the manuscript. It does not change with `pages`. Default: `1`                                                                                      |
| `bleedMm`         | Bleed added outside the finished size on all sides. The text and the page number keep their distance from the edge of the finished page. Default: `0`                          |
| `format`          | `"png"` or `"bmp"`. Default: `"png"`                                                                                                                                           |
| `color`           | `"monochrome"` for 1-bit black and white, or `"grayscale"` for 8-bit gray. Default: `"monochrome"`                                                                             |
| `decoratePage`    | Called with the element of the paper and the page's index just before it becomes an image. Text that also belongs in the preview and the PDF goes in `settings.frames` instead |
| `signal`          | An `AbortSignal` that stops the export                                                                                                                                         |

### `exportPdf`

Turns the whole manuscript into one PDF for a print shop or a convenience-store copier.
Also imported from `@sushichan044/kg-viewer/export`.

```ts
import { exportPdf } from "@sushichan044/kg-viewer/export";

const { composed, typography } = output; // from useManuscript

const pdf = await exportPdf({ composed, typography, title: "吾輩は猫である" });
if (pdf.ok) save(new Blob([pdf.value], { type: "application/pdf" }));
else showMissing(pdf.error.glyphs); // [{ text: "🐈", pages: [0] }]
```

The file is written as PDF/X-1a:2001. Text is black ink only (K 100%), and the fonts are
embedded. Grid lines and diagnostics are left out. A character that the font does not have
cannot be embedded, so the export fails and lists those characters with their pages.

| Option            | Description                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------- |
| `composed`        | The whole typeset manuscript. Required                                                              |
| `typography`      | The fonts used to typeset it. Required                                                              |
| `title`           | The title of the document. Required                                                                 |
| `startPageSide`   | Side of the first page, `"left"` or `"right"`. Default: `"right"`                                   |
| `showPageNumber`  | Draw page numbers. Default: `true`                                                                  |
| `startPageNumber` | Number of the first page. Default: `1`                                                              |
| `bleedMm`         | Bleed added outside the finished size on all sides. Default: `0`, which keeps the page at that size |
| `signal`          | An `AbortSignal` that stops the export                                                              |

### `DiagnosticList`

| Prop                 | Description                                                                             |
| -------------------- | --------------------------------------------------------------------------------------- |
| `diagnostics`        | Diagnostics to list. Required                                                           |
| `onSelect`           | Makes each item clickable, with its position as a button. Called with the diagnostic    |
| `onFix`              | Adds a button to each item that offers an edit. See [Fix diagnostics](#fix-diagnostics) |
| `activeDiagnosticId` | The selected diagnostic                                                                 |
| `emptyMessage`       | Shown when there are no diagnostics                                                     |
| `className`          | Class added to the list                                                                 |

### `ProofreadingRules`

| Prop        | Description                           |
| ----------- | ------------------------------------- |
| `rules`     | Changes from `recommended`. Required  |
| `onChange`  | Called with the new changes. Required |
| `className` | Class added to the list               |

### TipTap extensions

Imported from `@sushichan044/kg-viewer/tiptap`. `DiagnosticPopover` is imported
from `@sushichan044/kg-viewer`.

| Name                                                | Description                                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `results`                                           | Option of `ManuscriptDiagnostics`. The `results` of `useManuscript`. Each new result is highlighted                |
| `setManuscriptDiagnostics({ source, diagnostics })` | Command. The same without `results`. Highlights `diagnostics`, which were computed from `source`                   |
| `clearManuscriptDiagnostics()`                      | Command. Removes the highlights                                                                                    |
| `selectManuscriptDiagnostic(id)`                    | Command. Selects the text of a diagnostic and scrolls to it                                                        |
| `fixManuscriptDiagnostic(id)`                       | Command. Applies the `fix` of a diagnostic, or its `suggestion`. Does nothing if that text has changed             |
| `fixAllManuscriptDiagnostics()`                     | Command. Fixes everything that is safe to fix. Needs `results`                                                     |
| `setManuscriptSource(source)`                       | Command of `PlainText`. Replaces the text. Only the lines that differ change, so the caret stays in place          |
| `onHover`                                           | Option of `ManuscriptDiagnostics`. Called with the props of `DiagnosticPopover`, or `null` when the pointer leaves |
| `onSourceChange`                                    | Option of `ManuscriptUpdate`. Called with the edited text                                                          |
| `onCaretChange`                                     | Option of `ManuscriptUpdate`. Called with `{ source, offset }` when the writer moves the caret or edits            |
| `setManuscriptNotation(notation)`                   | Command. Switches the notation, `"kakuyomu"` or `"pixiv"`                                                          |
| `setManuscriptRuby({ reading })`                    | Command. Same as the ruby key. With `reading`, also fills it in                                                    |
| `toggleManuscriptEmphasis()`                        | Command. Same as the emphasis key                                                                                  |
| `openingBrackets`                                   | Option of `ParagraphIndent`. Characters that start a paragraph without an indent. Default: `「『（〈【〝“`         |
| `toManuscriptContent(source)`                       | Text to TipTap content, one paragraph a line                                                                       |
| `getManuscriptSource(editor)`                       | Editor content to text, with LF line breaks                                                                        |
| `DiagnosticPopover`                                 | Shows `diagnostics` next to `anchor`. Calls `onClose` on Escape. Inherits CSS variables from where you render it   |

- While you type, highlights move with the text. Results for a text that is no longer
  the current one are ignored, so outdated results are safe to pass.
- Each text block is a line. Other nodes are read with their TipTap `renderText`,
  so a custom node can stand for notation such as ruby.
- The ruby and emphasis commands do nothing if the notation cannot hold the selected
  text, such as text over two lines.
- TipTap reads options once, when the editor is created. Pass functions that stay
  valid, such as state setters.

### Display a manuscript composed elsewhere

`NovelViewer` also accepts the result of
[`composeManuscript`](https://github.com/sushichan044/kg/blob/main/packages/core/README.md)
without `typography`. It then loads the font and typesets the text again with the
font's real metrics, on the main thread.

To use the same metrics yourself, for example to count pages, wrap your components
in `TypographyProvider` and call `useTypography(fontPreset)`. It suspends while the
font loads.

## License

MIT. The bundled fonts have
[their own licenses](https://github.com/sushichan044/kg/blob/main/packages/viewer/assets/README.md).
