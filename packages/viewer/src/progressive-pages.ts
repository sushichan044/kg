import type { ManuscriptDiagnostic, NovelPage } from "@sushichan044/kg-core";
import { useEffect, useState } from "react";

/**
 * ページの本文と、その原稿への診断。本ではページごとに原稿が違う。描く内容としての `page` は最新の組版結果とは限らず、見た目が変わらないあいだは前のものを残す。
 *
 * ノンブルのように、本文が同じでも変わるものは入れない。入れると古い値が残るので、
 * ページの並びから別に求めて描く。
 */
export type PageContent = Readonly<{
  page: NovelPage;
  diagnostics: readonly ManuscriptDiagnostic[];
}>;

type ProgressivePage = Readonly<{
  id: string;
  pageIndex: number;
  content: PageContent | null;
}>;

type Slot = Readonly<{
  content: PageContent;
  // content が反映している最新の組版結果と診断
  source: PageContent;
}>;

type Progress = Readonly<{
  sources: readonly PageContent[];
  slots: ReadonlyArray<Slot | null>;
}>;

/**
 * 表示中のページから前後にこの枚数までは、組版結果が変わったらその場で描く。
 */
const IMMEDIATE_REACH = 2;

/**
 * 1 回に描き直すページの数と、見た目の比較に使う時間の上限。入力や描画を 1 フレーム以上待たせないようにする。
 */
const PAGES_PER_STEP = 2;
const STEP_BUDGET_MS = 8;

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

function sameSource(left: PageContent | undefined, right: PageContent): boolean {
  return left?.page === right.page && left.diagnostics === right.diagnostics;
}

function sameSources(left: readonly PageContent[], right: readonly PageContent[]): boolean {
  return (
    left === right ||
    (left.length === right.length &&
      right.every((source, index) => sameSource(left[index], source)))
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

function renew(slot: Slot | null, source: PageContent): Slot {
  // 前の方を編集すると、後ろのページはどれも位置だけが動く。描くものは同じなので、前の内容を残す
  if (
    slot !== null &&
    (slot.content.page === source.page || looksEqual(slot.content.page.stages, source.page.stages))
  ) {
    const before = pageDiagnostics(slot.content.page, slot.content.diagnostics);
    if (before.length === 0 && pageDiagnostics(source.page, source.diagnostics).length === 0)
      return { content: slot.content, source };
  }
  return { content: source, source };
}

function settleNear(progress: Progress, focus: number): Progress {
  const { sources, slots } = progress;
  const last = Math.min(focus + IMMEDIATE_REACH, sources.length - 1);
  let settled: Array<Slot | null> | undefined;
  for (let index = Math.max(0, focus - IMMEDIATE_REACH); index <= last; index += 1) {
    const source = sources[index];
    if (source === undefined || sameSource(slots[index]?.source, source)) continue;
    settled ??= [...slots];
    settled[index] = renew(slots[index] ?? null, source);
  }
  return settled === undefined ? progress : { ...progress, slots: settled };
}

/**
 * 表示中のページに近い順に、残りのページを少しだけ進める。
 */
function advance(progress: Progress, focus: number): Progress {
  const { sources } = progress;
  const slots = [...progress.slots];
  const startedAt = performance.now();
  let drawn = 0;
  for (let distance = 0; distance < sources.length; distance += 1) {
    for (const index of distance === 0 ? [focus] : [focus + distance, focus - distance]) {
      const source = sources[index];
      const slot = slots[index] ?? null;
      if (source === undefined || sameSource(slot?.source, source)) continue;
      const renewed = renew(slot, source);
      slots[index] = renewed;
      if (renewed.content !== slot?.content) drawn += 1;
      if (drawn >= PAGES_PER_STEP || performance.now() - startedAt >= STEP_BUDGET_MS)
        return { ...progress, slots };
    }
  }
  return { ...progress, slots };
}

/**
 * 組版結果をページごとに描く順を決める。
 *
 * 表示中のページとその前後はすぐに、残りは空いた時間に少しずつ、近い順に新しくする。長い原稿では
 * 全ページで数十万の要素になり、まとめて描くと入力が何秒も止まるからだ。まだ一度も描いていない
 * ページは `null` で、描き直しを待つページは前の内容のままになる。
 */
export function useProgressivePages(
  sources: readonly PageContent[],
  visiblePage: number,
): readonly ProgressivePage[] {
  const focus = Math.min(Math.max(visiblePage, 0), Math.max(0, sources.length - 1));
  const [stored, setProgress] = useState<Progress>({ sources: [], slots: [] });
  const current = sameSources(stored.sources, sources)
    ? stored
    : { sources, slots: sources.map((_, index) => stored.slots[index] ?? null) };
  const progress = settleNear(current, focus);
  if (progress !== stored) setProgress(progress);

  useEffect(() => {
    if (
      progress.sources.every((source, index) => sameSource(progress.slots[index]?.source, source))
    )
      return;
    // setTimeout は背後のタブで 1 秒に 1 回まで間引かれ、画像の書き出しが進まなくなる
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener("message", () => {
      setProgress((latest) => (latest === progress ? advance(latest, focus) : latest));
    });
    port1.start();
    port2.postMessage(null);
    return () => {
      port1.close();
    };
  }, [progress, focus]);

  return progress.slots.map((slot, pageIndex) => ({
    id: `page:${pageIndex}`,
    pageIndex,
    content: slot?.content ?? null,
  }));
}
