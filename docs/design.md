# Architecture

`kg` is a local browser previewer for Japanese plain-text manuscripts. The
repository separates reusable manuscript processing from rendering and from the
application that loads files and presents the browser shell.

## Dependency direction

```text
Go server
    │ HTTP + SSE
    ▼
internal/frontend ──▶ packages/viewer ──▶ packages/core
        │                                      ▲
        └──────────────────────────────────────┘
```

- `packages/core` has no React, DOM, filesystem, or browser-storage dependency.
- `packages/viewer` depends on core and React, but not on the application.
- `internal/frontend` consumes public package APIs and owns orchestration.
- The Go server owns filesystem access, not manuscript processing.

## Core processing

`@sushichan044/kg-core` provides four explicit boundaries:

```text
source ──parse──▶ ParsedManuscript ──compose──▶ ComposedManuscript
                       │                              │
                       └────────proofread─────────────┘──▶ diagnostics
```

The values crossing these boundaries are readonly plain objects. Core does not
own a controller, subscription lifecycle, preferences, selection, or
persistence.

Parsers normalize service-specific source notation into display graphemes and a
closed annotation union. Ruby readings preserve their semantic association as
`group`, `mono`, or `jukugo`. The built-in `novelComposer` applies Japanese line
breaking and paragraph-wide line adjustment, then emits a `glyph | combined-glyph | glue | kern |
suppressed` inline-item stream and positioned annotation fragments. Glyphs expose
separate typographic layout and visual render spans. Core pairs that layout with the
manuscript and the settings it already validated. Proofreading rules declare
which manuscript they inspect through a `kind` discriminant on the rule itself. A config names
the rules to run with their severity and options, and a finding may carry an edit of the
source ([ADR 0009](adr/0009-configure-proofreading-like-a-linter.md)).

Source, display, and grapheme ranges share one structural representation but
use distinct branded types. Source and display offsets are zero-based,
end-exclusive UTF-16 offsets. Grapheme offsets index the parsed grapheme array.
Plugin IDs are a branded `NamespacedId` once validated at the boundary.

[Japanese typesetting model](jlreq-typesetting-model.md) documents the target
separation of JLReq rules, book style, runs, ruby associations, boundaries, and
render units. [ADR 0006](adr/0006-separate-jlreq-rules-policy-and-layout-model.md)
records the design decision. Rules/policy and internal-model migration are
implemented: oriented runs and ruby indexes feed independent boundary records,
a candidate resolver, a numeric allocator, and paragraph DP. Adjustment order
and visual cost are separate. Public render units retain exact or shared source
placements. The synchronous run measurement contract distinguishes aggregate
advance from cluster mappings. The default provider estimates widths without a
font; `createShapedRunMeasurer` measures through a `Shaper`, which the viewer
implements with HarfBuzz. Ruby reading units and emphasis marks
carry explicit inline and block placement. Candidate-local ruby placement and
cluster-aligned group reading allocation feed paragraph scoring. Paragraphs are
searched in stages, starting with lines that fit within the bounded adjustments,
and scored by the total strain across the paragraph ([ADR 0007](adr/0007-weigh-line-adjustments-across-the-paragraph.md)).
Decoration
clearance is checked in the fixed half-em right-side area; impossible combinations
return a composition refusal. Emphasis boxes retain their centers at half size
and omit the punctuation classes named in JLReq 3.3.9.

Each concept is one module holding a type and a companion object of the same
name, which owns that type's schema and operations. `index.ts` only re-exports.

The package has four entry points, split by what the importer is doing rather
than by where the code lives:

- `@sushichan044/kg-core` — running the pipeline and reading its result.
- `@sushichan044/kg-core/lint` — proofreading, including authoring rules.
- `@sushichan044/kg-core/plugin` — supplying an implementation to core: a
  parser, a composer, or a measurer.
- `@sushichan044/kg-core/transfer` — handing a composed manuscript to another
  thread.

A name is exported only when one of those four has to write it. Helpers core
keeps for itself are not exported at all, and a companion object is exported as
a value only when one of the four calls something on it — a companion holding
nothing but a schema, or whose operations only core itself calls, is exported
with `export type`, which keeps its schema out of the API.

Two consequences worth stating. Nothing outside `src/proofreading` imports from
it, so an application that only parses and composes never pulls the rules in.
Diagnostics stay in the root entry regardless, because parser warnings travel as
the same type.

## Runtime validation

Core exports Valibot schemas for its public DTOs and settings. TypeScript types
are inferred from those schemas. Parser results, composer settings and results,
and proofreading reports are validated at their public boundaries.

Custom composers supply schemas for their settings and layout. This keeps
runtime validation extensible without teaching core the shape of every future
layout. Structural and cross-field failures return `ManuscriptResult` errors;
core does not clamp invalid values or accept partially valid plugin output.

Each stage owns a discriminated error union, and a failed `ManuscriptResult`
carries exactly one of its variants so callers can branch exhaustively. A
plugin reports its own refusal as a `Rejection` carrying a reason, which core
converts into a variant of that stage's union.

Internal code trusts values after they cross a validated boundary. Manuscripts and
layouts that core built itself are remembered by identity and are not parsed again
at the next boundary; a copied or altered value is validated in full. React props
and reducer actions are not repeatedly parsed when their producers are already
typed internal code.

## Viewer

`@sushichan044/kg-viewer` has two halves that meet at a composed manuscript.

`useManuscript` turns source text into one. It parses, composes with real font
metrics, and proofreads, in a Web Worker when the application supplies one and
on the main thread otherwise. It processes one input at a time, drops inputs
that a newer one replaced, and keeps the last result while the next is pending
or after it fails. The worker entry is `@sushichan044/kg-viewer/worker`; the
message protocol lives in the private `packages/worker-rpc`, which is bundled
into the viewer.

`NovelViewer` draws one. It receives the composed snapshot, the fonts used to
compose it, diagnostics, the active diagnostic ID, and presentation options such
as zoom, spread, and `showGrid`. `DiagnosticList` receives the same diagnostic
selection state. The optional ruling is a decoration layer; turning it off does
not recompose or reposition the text. Given a snapshot without fonts,
`NovelViewer` loads them and composes the text again with their metrics.

The viewer does not load manuscripts, choose settings, or persist preferences. It takes a
proofreading config, but only for built-in rules, because functions cannot be sent to a
worker. DOM-only navigation remains available through the viewer
ref handle. Visible-page changes are reported as events. The viewer draws
combined units directly, maps diagnostic bands through exact/shared source
placements, and consumes core's decoration coordinates without deciding
typography.

The `/export` entry turns pages into PNG or BMP files. It draws one page at a time off
screen and encodes it in a worker of its own. It hands over one image per page, so
progress, file names, and archives are left to the application.

Margins are measured from the edge of the finished page. A bleed only widens the sheet
around it, so `folioPlacement` and the page geometry never depend on the bleed. The page
number keeps one character of space above the text, as JLReq asks, and moves with the top
margin. When that would put it closer to the edge of the page than to the text, it is
centered in the margin instead, so that trimming does not cut it.

It also turns the whole manuscript into one PDF/X-1a:2001 file. The browser's own
printing cannot choose black ink, the trim size, or the PDF version, so the viewer
writes the file itself: it places glyph ids with HarfBuzz by the same rules as
`structural.css`, embeds the glyphs it used, and never substitutes a font. A character
that the font lacks fails the export instead of printing differently per machine.
The page is exactly the finished size by default, because convenience-store copiers
scale the page box to the sheet. A bleed is added only on request.

Text apart from the manuscript, such as a title, is a text frame in the composition
settings. Core typesets it with the rules of the body and returns it beside the pages, so
the preview, the images, and the PDF draw the same result. Each of them draws only what the
composed manuscript holds; none adds text of its own except the page number. See
[ADR 0010](adr/0010-place-text-frames-in-the-composition.md).

Viewer CSS is explicitly imported and scoped with the `kgv-` namespace. React
and React DOM remain peer dependencies.

## Frontend application

`internal/frontend` owns the application reducer, creates the worker, and gets
processing results from the viewer's `useManuscript`. It also owns:

- file catalog and content requests;
- the editor, and drafts that save themselves to the file;
- server-sent file events;
- selected document and diagnostic state;
- composition settings, proofreading rules, grid visibility, and zoom;
- the ZIP of the image files that the viewer's `exportPageImages` makes, and the download of its `exportPdf`;
- desktop and mobile shells; and
- local and session persistence.

A `Draft` holds the text being edited and the revision on disk it is based on. It
saves shortly after typing stops. A change made outside kg is brought into the
editor when there is no unsaved edit. Otherwise nothing is saved until the user
chooses which text to keep. Drafts outlive a switch to another file, so an edit that
could not be saved stays available. The editor connects the viewer's TipTap
extensions; core and viewer know nothing about files.

Processing failures replace the preview with an explicit error instead of
showing a stale composed snapshot. The pipeline runs in a worker. After an edit,
only the changed paragraphs are composed and sent back, and the viewer draws the
pages near the visible one first
([ADR 0008](adr/0008-recompose-only-the-paragraphs-that-changed.md)).

## Persistence

Application selection and manuscript preferences use separate keys:

- `kg.app.state.v1` stores the selected path.
- `kg.manuscript.preferences.v7` stores the notation, composition settings,
  margins, bleed, proofreading rules that differ from the recommended ones, grid
  visibility, spread layout, zoom, and fit mode.
- per-document visible-page state uses best-effort session storage.

The frontend validates current payloads with Valibot and falls back to defaults
for malformed or incompatible values. Keys from earlier versions are not read,
so preferences saved before version 7 reset to the defaults. The only
migration happens inside version 7: an A5 payload with the former margins
(top 12 mm, bottom 16.55 mm) has the two margins swapped.

## Server boundary

The Go server is the only filesystem owner and watcher. It exposes file
discovery and content through HTTP and reports catalog, file, and process
changes through server-sent events. It also saves content: a save names the
revision it was based on, and the server refuses it when the file has changed
since. It creates and renames manuscripts without ever replacing a file, and refuses
names that Windows cannot store. Files are
listed with the numbers in their names in order. A saved file keeps its line endings and byte order mark. Files that are
not UTF-8 are sent as they are on disk and cannot be saved; the frontend shows
them as Shift_JIS, read-only. Release builds embed the frontend in the Go
binary; development uses the same HTTP boundary through the frontend proxy.

On Windows a watched folder stays open, and Windows refuses to rename a folder
that contains an open one. kg therefore opens only the topmost folder there and
has Windows report the changes below it. For the same reason the background
server works in its state directory, not in the writer's folder.

The frontend parses HTTP responses and server-sent event payloads with Valibot
schemas rather than asserting their declared shape, since both arrive as text
from outside the type system.

## Non-goals

The architecture does not provide print-accurate typesetting or generic annotations.
Text is never corrected without the author asking for it. The optional ruling is not a promise that the layout
behaves like manuscript paper. Those capabilities require concrete use cases
before their contracts are added.
