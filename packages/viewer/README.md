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

export function Preview({ source }: { source: string }) {
  const { output } = useManuscript({
    source,
    notation: "kakuyomu", // or "pixiv"
    settings: NovelCompositionSettings.defaults,
    worker: createWorker,
  });
  if (output === null) return <p>Loading...</p>;

  return (
    <>
      <div className="preview" style={{ height: "80dvh" }}>
        <NovelViewer
          composed={output.composed}
          typography={output.typography}
          diagnostics={output.diagnostics}
        />
      </div>
      <DiagnosticList diagnostics={output.diagnostics} />
    </>
  );
}
```

`NovelViewer` fills the height of its parent, so give the parent a height.

With Vite, add this to `vite.config.ts`:

```ts
export default defineConfig({
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@sushichan044/kg-viewer", "harfbuzzjs"] },
});
```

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

Set these on `:root` or on any element around the components:

| Variable            | Default                      | Applies to                                    |
| ------------------- | ---------------------------- | --------------------------------------------- |
| `--kgv-surface`     | `#fff`                       | Background around the pages                   |
| `--kgv-padding`     | `2rem`                       | Space between the viewer's edge and the pages |
| `--kgv-page-gap`    | `2rem`                       | Space between pages                           |
| `--kgv-paper`       | `#fff`                       | Page background                               |
| `--kgv-text`        | `#000`                       | Page text                                     |
| `--kgv-page-shadow` | `0 1px 4px rgb(0 0 0 / 15%)` | Page `box-shadow`                             |
| `--kgv-grid`        | `rgb(0 174 204 / 30%)`       | Grid line color                               |
| `--kgv-grid-width`  | `1px`                        | Grid line width                               |
| `--kgv-diagnostic`  | `#c94d54`                    | Highlight on text with a diagnostic           |
| `--kgv-panel`       | `#fff`                       | Background of diagnostic popovers and buttons |
| `--kgv-panel-text`  | `#000`                       | Text of diagnostic popovers and buttons       |
| `--kgv-focus`       | `#738299`                    | Focus ring and selected diagnostic            |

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

| Class                                                     | Element                     | Attributes to select on                                                                        |
| --------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------- |
| `.kgv-viewer`                                             | Viewer root                 |                                                                                                |
| `.kgv-viewport`                                           | Scroll container            |                                                                                                |
| `.kgv-page`                                               | Page                        | `data-page-index` (from 0), `data-page-side="left"` or `"right"`                               |
| `.kgv-folio`                                              | Page number                 |                                                                                                |
| `.kgv-running-head`                                       | Running head (柱) of a book |                                                                                                |
| `.kgv-stage`                                              | Column block (段) in a page |                                                                                                |
| `.kgv-line`                                               | Line                        |                                                                                                |
| `.kgv-cell`                                               | Character                   | `data-diagnostic`, `data-diagnostic-active`, `data-diagnostic-severity="warning"` or `"error"` |
| `.kgv-diagnostic-popover`                                 | Popover on highlighted text |                                                                                                |
| `.kgv-diagnostics`                                        | `DiagnosticList`            |                                                                                                |
| `.kgv-diagnostic-item`                                    | Item in the list            | `data-diagnostic-severity`                                                                     |
| `.kgv-diagnostic-location`, `.kgv-diagnostic-description` | Position and message        |                                                                                                |
| `.kgv-diagnostic-jump`                                    | Button in a list item       | `aria-current="true"` when selected                                                            |
| `.kgv-diagnostics-empty`                                  | `emptyMessage` of the list  |                                                                                                |

For example, a different highlight for errors:

```css
.kgv-cell[data-diagnostic-severity="error"] {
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

Takes `source`, `notation`, `settings`, and `worker`, and returns:

| Field     | Value                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| `output`  | The last successful result: `composed`, `typography`, `diagnostics`, and `proofreadFailure`. `null` at first. |
| `pending` | `true` while `output` is older than the current input.                                                        |
| `failure` | Why the current input failed, or `null`. `ManuscriptFailure.describe(failure)` returns a message.             |
| `retry`   | Processes the current input again.                                                                            |

- While new input is processed or after it fails, `output` keeps the previous
  result, so the preview does not disappear.
- If input changes faster than it can be processed, only the latest is processed.
- `proofreadFailure` is set when only proofreading failed. The rest of `output` is
  still valid.
- `worker` accepts a function or a `Worker`. With a function, a crashed worker is
  replaced on the next request. With a `Worker`, you must pass a new one.
- Without `worker`, the same work runs on the main thread and blocks input while a
  long manuscript is processed.

- Only the paragraphs that changed are typeset again. In Chromium, a one-paragraph
  edit to a 100,000-character manuscript appears in about 0.3 seconds.

### `NovelViewer`

Pages near the visible one are drawn at once, and the rest shortly after, nearest
first. A page that is not drawn yet has `aria-busy="true"`. To capture every page,
wait until no `.kgv-page[aria-busy]` remains, or render one page at a time.

Only `composed` is required.

| Prop                 | Description                                                                         |
| -------------------- | ----------------------------------------------------------------------------------- |
| `composed`           | The typeset manuscript                                                              |
| `typography`         | The fonts used to typeset it. See [below](#display-a-manuscript-composed-elsewhere) |
| `diagnostics`        | Diagnostics to highlight                                                            |
| `activeDiagnosticId` | The selected diagnostic. The viewer scrolls to it                                   |
| `onDiagnosticSelect` | Called when a highlight's button is pressed                                         |
| `showGrid`           | Draw grid lines. Default: `true`                                                    |
| `spread`             | Show facing pages. Default: `false`                                                 |
| `startPageSide`      | Side of the first page, `"left"` or `"right"`. Default: `"right"`                   |
| `fit`                | Keep the zoom at a value that shows a whole page. Default: `false`                  |
| `zoom`               | Control the zoom: `{ value, min, max, step, onChange }`, in percent                 |
| `onViewEvent`        | Called with `{ kind: "visible-page.change", page }` on scroll                       |
| `ariaLabel`          | Accessible name                                                                     |
| `className`          | Class added to `.kgv-viewer`                                                        |
| `ref`                | `scrollToPage(index)`, `scrollToDiagnostic(id)`, and `getVisiblePage()`             |

### `DiagnosticList`

| Prop                 | Description                                               |
| -------------------- | --------------------------------------------------------- |
| `diagnostics`        | Diagnostics to list. Required                             |
| `onSelect`           | Adds a button to each item, and is called when it is used |
| `activeDiagnosticId` | The selected diagnostic                                   |
| `emptyMessage`       | Shown when there are no diagnostics                       |
| `className`          | Class added to the list                                   |

### `useBook`

Typesets a whole book: a title page, a title and author where each section opens,
running heads (柱), and page numbers. Pass its output to `NovelViewer`:

```tsx
import { BookSettings } from "@sushichan044/kg-core";
import { NovelViewer, useBook } from "@sushichan044/kg-viewer";

const { output } = useBook({
  book: {
    title: "夜の図書館",
    author: "山田太郎",
    parts: [
      { kind: "title-page", back: "blank" },
      { kind: "section", source, notation: "kakuyomu" },
    ],
  },
  settings: BookSettings.defaults,
  worker: createWorker,
});

if (output === null) return <p>Loading...</p>;
return <NovelViewer {...output} spread />;
```

It returns the same fields as `useManuscript`; describe a `failure` with
`BookFailure.describe`. `output.composed` is a book, and each
diagnostic has the index of its section in `parts` as `part`.

`settings` and the text on each page work as described in
[Compose a book](https://github.com/sushichan044/kg/blob/main/packages/core/README.md#compose-a-book).
Pass the callbacks as `content`. They run on the main thread while rendering, so they
can use props and state but must not have side effects. You can create them on every
render: the body is typeset again only when an opening changes.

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
