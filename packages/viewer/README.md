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

## Edit a manuscript

`ManuscriptEditor` is a plain-text manuscript editor built on
[TipTap](https://tiptap.dev). It keeps IME composition intact, pastes and copies
plain text with the original line breaks, and marks proofreading diagnostics in
the text. It is a separate entry point, so install TipTap only if you use it:

```sh
pnpm add @tiptap/core @tiptap/pm @tiptap/react
```

With Vite, pre-bundle the editor together with TipTap. Otherwise the development
server loads ProseMirror twice and the editor fails to start:

```ts
export default defineConfig({
  worker: { format: "es" },
  optimizeDeps: {
    exclude: ["@sushichan044/kg-viewer", "harfbuzzjs"],
    include: ["@sushichan044/kg-viewer/editor", "@tiptap/react"],
  },
});
```

Connect it to `useManuscript` for a live preview. `createWorker` is the function
from the quick start.

```tsx
import { NovelCompositionSettings } from "@sushichan044/kg-core";
import { NovelViewer, useManuscript } from "@sushichan044/kg-viewer";
import { ManuscriptEditor } from "@sushichan044/kg-viewer/editor";
import type { ManuscriptEditorHandle } from "@sushichan044/kg-viewer/editor";
import { useRef, useState } from "react";

import "@sushichan044/kg-viewer/styles.css";
import "@sushichan044/kg-viewer/editor.css";

function Workspace({ defaultSource }: { defaultSource: string }) {
  const editor = useRef<ManuscriptEditorHandle>(null);
  const [source, setSource] = useState(defaultSource);
  const { output } = useManuscript({
    source,
    notation: "kakuyomu",
    settings: NovelCompositionSettings.defaults,
    worker: createWorker,
  });
  return (
    <>
      <ManuscriptEditor
        ref={editor}
        defaultSource={defaultSource}
        onSourceChange={setSource}
        diagnostics={output && { source: output.composed.parsed.source, items: output.diagnostics }}
      />
      {output && (
        <NovelViewer
          composed={output.composed}
          typography={output.typography}
          diagnostics={output.diagnostics}
          onDiagnosticSelect={({ id }) => editor.current?.selectDiagnostic(id)}
        />
      )}
    </>
  );
}
```

See [`ManuscriptEditor`](#manuscripteditor) for its props.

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

For anything else, load your CSS after `styles.css` (and `editor.css`) and select these classes. One
class is enough to override a default color, border, or shadow.

| Class                                                     | Element                                                           | Attributes to select on                                                                        |
| --------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `.kgv-viewer`                                             | Viewer root                                                       |                                                                                                |
| `.kgv-viewport`                                           | Scroll container                                                  |                                                                                                |
| `.kgv-page`                                               | Page                                                              | `data-page-index` (from 0), `data-page-side="left"` or `"right"`                               |
| `.kgv-folio`                                              | Page number                                                       |                                                                                                |
| `.kgv-stage`                                              | Column block (段) in a page                                       |                                                                                                |
| `.kgv-line`                                               | Line                                                              |                                                                                                |
| `.kgv-cell`                                               | Character                                                         | `data-diagnostic`, `data-diagnostic-active`, `data-diagnostic-severity="warning"` or `"error"` |
| `.kgv-diagnostic-popover`                                 | Popover on highlighted text                                       |                                                                                                |
| `.kgv-diagnostics`                                        | `DiagnosticList`                                                  |                                                                                                |
| `.kgv-diagnostic-item`                                    | Item in the list                                                  | `data-diagnostic-severity`                                                                     |
| `.kgv-diagnostic-location`, `.kgv-diagnostic-description` | Position and message                                              |                                                                                                |
| `.kgv-diagnostic-jump`                                    | Button in a list item                                             | `aria-current="true"` when selected                                                            |
| `.kgv-diagnostics-empty`                                  | `emptyMessage` of the list                                        |                                                                                                |
| `.kgv-editor`                                             | `ManuscriptEditor`. Set its font, font size, and line height here |                                                                                                |
| `.kgv-editor-content`                                     | Text area of the editor                                           |                                                                                                |
| `.kgv-editor-diagnostic`                                  | Highlighted text in the editor                                    |                                                                                                |
| `.kgv-editor-warning`, `.kgv-editor-error`                | The same text, by severity                                        |                                                                                                |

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

### `NovelViewer`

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

### `ManuscriptEditor`

Imported from `@sushichan044/kg-viewer/editor`. Only `defaultSource` is required.

| Prop                | Description                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------- |
| `defaultSource`     | The initial text. To open another manuscript, change the `key`, which also resets the undo history              |
| `onSourceChange`    | Called with the edited text. Line breaks become LF. During IME composition it waits until the text is committed |
| `onComposingChange` | Called with `true` when an IME composition starts and `false` when it ends                                      |
| `diagnostics`       | `{ source, items }`, where `source` is the text that `items` were computed from                                 |
| `extensions`        | TipTap extensions to add, such as a character counter. Read once, when the editor is created                    |
| `autoFocus`         | Focus the editor when it is created. Default: `false`                                                           |
| `ariaLabel`         | Accessible name                                                                                                 |
| `className`         | Class added to `.kgv-editor`                                                                                    |
| `ref`               | `focus()`, `selectDiagnostic(id)`, and `editor`, the TipTap `Editor` or `null`                                  |

- While you type, highlights move with the text. New diagnostics are shown once
  their `source` matches the text in the editor.
- The manuscript is plain text. Nodes and marks from `extensions` do not reach
  `onSourceChange`.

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
