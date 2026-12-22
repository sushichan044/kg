import type {
  ComposedBook,
  ComposedOpening,
  ManuscriptDiagnostic,
  NovelComposedManuscript,
  NovelCompositionSettings,
} from "@sushichan044/kg-core";

import type { PageContent } from "./progressive-pages";

/**
 * 紙面のうち、本文と別に決まるもの
 */
type PageFrame = Readonly<{
  side: "left" | "right";
  runningHead: string | null;
  folio: string | null;
  opening: ComposedOpening | null;
}>;

/**
 * 1 つの原稿でも本でも同じように描けるようにした、ページの並び
 */
export type ViewerPages = Readonly<{
  kind: "manuscript" | "book";
  settings: NovelCompositionSettings;
  geometry: NovelComposedManuscript["layout"]["geometry"];
  /**
   * 組版結果が変わるまで同じ参照を保つ値
   */
  source: object;
  contents: readonly PageContent[];
  frames: readonly PageFrame[];
}>;

/**
 * `part` は本の中の位置。省いたものは、どの部分にも当てはまるとみなす。
 */
export type ViewerDiagnostic = ManuscriptDiagnostic & Readonly<{ part?: number }>;

const EMPTY_PAGE: PageContent["page"] = { range: null, stages: [] };
const NO_DIAGNOSTICS: readonly ManuscriptDiagnostic[] = [];

function sideAt(index: number, first: "left" | "right"): "left" | "right" {
  if (index % 2 === 0) return first;
  return first === "right" ? "left" : "right";
}

function pagesOfBook(book: ComposedBook, diagnostics: readonly ViewerDiagnostic[]): ViewerPages {
  const byPart = book.parts.map((_, part) => {
    const own = diagnostics.filter((diagnostic) => (diagnostic.part ?? part) === part);
    return own.length === 0 ? NO_DIAGNOSTICS : own;
  });
  const contents: PageContent[] = [];
  const frames: PageFrame[] = [];
  for (const { side, runningHead, folio, content } of book.pages) {
    const part = content.kind === "part" ? book.parts[content.part] : undefined;
    const page =
      content.kind === "part" && part?.kind === "section"
        ? part.composed.layout.pages[content.page]
        : undefined;
    contents.push({
      page: page ?? EMPTY_PAGE,
      diagnostics: (content.kind === "part" ? byPart[content.part] : undefined) ?? NO_DIAGNOSTICS,
    });
    frames.push({
      side,
      runningHead,
      folio,
      opening: content.kind === "part" && content.page === 0 ? (part?.opening ?? null) : null,
    });
  }
  return {
    kind: "book",
    settings: book.settings.composition,
    geometry: book.geometry,
    source: book.pages,
    contents,
    frames,
  };
}

export function isBook(composed: NovelComposedManuscript | ComposedBook): composed is ComposedBook {
  return "parts" in composed;
}

export function viewerPagesOf(
  composed: NovelComposedManuscript | ComposedBook,
  diagnostics: readonly ViewerDiagnostic[],
  startPageSide: "left" | "right",
): ViewerPages {
  if (isBook(composed)) return pagesOfBook(composed, diagnostics);
  const { pages, geometry } = composed.layout;
  return {
    kind: "manuscript",
    settings: composed.settings,
    geometry,
    source: pages,
    contents: pages.map((page) => ({ page, diagnostics })),
    frames: pages.map((_, index) => ({
      side: sideAt(index, startPageSide),
      runningHead: null,
      folio: String(index + 1),
      opening: null,
    })),
  };
}
