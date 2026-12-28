import type { NovelComposedManuscript } from "@sushichan044/kg-core";

/**
 * 1 ページに載る文字 画像の代替テキストに使う
 *
 * 先頭のページでは、題名などの枠の文字を本文の前に置く
 */
export function pageText(
  { layout, parsed, settings }: NovelComposedManuscript,
  index: number,
): string {
  const range = layout.pages[index]?.range?.display;
  const body = range === undefined ? "" : parsed.displayText.slice(range.start, range.end);
  const frames = index === 0 ? (settings.frames ?? []).map(({ text }) => text).join("\n") : "";
  return [frames, body].filter((text) => text !== "").join("\n\n");
}

/**
 * ページの番号を、名前の順に並べてもページの順になる桁数にする
 */
export function pageStem(index: number, count: number): string {
  return String(index + 1).padStart(Math.max(3, String(count).length), "0");
}
