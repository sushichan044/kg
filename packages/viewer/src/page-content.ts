import type {
  ManuscriptDiagnostic,
  NovelComposedManuscript,
  NovelPage,
} from "@sushichan044/kg-core";
import { useDeferredValue } from "react";

/**
 * ページの本文と、原稿全体への診断。
 *
 * ノンブルのように、本文が同じでも変わるものは入れない。入れると、本文の変わらないページに古い値が残る。
 */
export type PageContent = Readonly<{
  page: NovelPage;
  diagnostics: readonly ManuscriptDiagnostic[];
}>;

/**
 * 表示中のページから前後にこの枚数までは、組版結果が変わったらその場で描く。
 */
const IMMEDIATE_REACH = 2;

const NO_PAGES: readonly PageContent[] = [];

export function pageDiagnostics(
  page: NovelPage,
  diagnostics: readonly ManuscriptDiagnostic[],
): readonly ManuscriptDiagnostic[] {
  if (diagnostics.length === 0 || page.range === null) return [];
  const { start, end } = page.range.graphemes;
  return diagnostics.filter(
    ({ range }) => range.graphemes.start < end && range.graphemes.end > start,
  );
}

/**
 * 原稿の中での位置を除いて、同じ値かどうか。
 */
function looksEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null)
    return false;
  if (Array.isArray(left))
    return (
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => looksEqual(item, right[index]))
    );
  const before = Object.entries(left);
  const after = new Map(Object.entries(right));
  return (
    before.length === after.size &&
    before.every(
      ([key, value]) =>
        after.has(key) &&
        (key === "range" ||
          key === "ranges" ||
          key === "annotationRange" ||
          key === "fragmentRange" ||
          looksEqual(value, after.get(key))),
    )
  );
}

/**
 * 描き直さなくてよいかどうか。前の方を編集すると後ろのページはどれも位置だけが動くが、描くものは同じ。
 * 診断のあるページは、診断の位置も動くので描き直す。
 */
export function drawsSame(before: PageContent | null, after: PageContent | null): boolean {
  if (before === after) return true;
  if (before === null || after === null) return false;
  return (
    pageDiagnostics(before.page, before.diagnostics).length === 0 &&
    pageDiagnostics(after.page, after.diagnostics).length === 0 &&
    looksEqual(before.page.stages, after.page.stages)
  );
}

/**
 * ページごとに、いま描く内容を選ぶ。
 *
 * 長い原稿では全ページで数十万の要素になり、まとめて描くと入力が止まる。表示中のページと
 * その前後だけをすぐに描き、残りは入力に割り込まれてもよい描画に回す。まだ一度も描いていない
 * ページは `null` で、描き直しを待つページは前の内容のままになる。
 */
export function usePageContents(
  pages: NovelComposedManuscript["layout"]["pages"],
  diagnostics: readonly ManuscriptDiagnostic[],
  visiblePage: number,
): ReadonlyArray<Readonly<{ id: string; content: PageContent | null }>> {
  const latest = pages.map((page) => ({ page, diagnostics }));
  const deferred = useDeferredValue(latest, NO_PAGES);
  // 原稿が短くなった直後は、表示中のページがもう無いことがある
  const focus = Math.min(visiblePage, latest.length - 1);
  return latest.map((content, index) => ({
    id: `page:${index}`,
    content: Math.abs(index - focus) <= IMMEDIATE_REACH ? content : (deferred[index] ?? null),
  }));
}
