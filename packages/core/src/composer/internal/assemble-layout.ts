import { ManuscriptRange } from "../../range/manuscript-range";
import type { NovelCompositionSettings } from "../composition-settings";
import { ManuscriptGeometry } from "../manuscript-geometry";
import { NovelLayout } from "../novel-layout";
import { NovelLine } from "../novel-line";
import type { NovelPage } from "../novel-page";
import { NovelStage } from "../novel-stage";
import { PlacedParagraph } from "./composed-paragraph";
import { paginateManuscript } from "./paginate-manuscript";
import type { PageSlots } from "./paginate-manuscript";

type PlacedLine = Readonly<{ placed: PlacedParagraph; index: number }>;

type AssembledPage = Readonly<{ slots: PageSlots<PlacedLine>; page: NovelPage }>;

/**
 * 段落を並べた組版結果。次に組むとき、同じ位置に同じ行が並ぶページを使い回すために残す。
 */
export type AssembledLayout = Readonly<{
  paragraphs: readonly PlacedParagraph[];
  pages: readonly AssembledPage[];
  layout: NovelLayout;
}>;

function* placedLines(paragraphs: readonly PlacedParagraph[]): Generator<PlacedLine> {
  for (const placed of paragraphs)
    for (let index = 0; index < placed.paragraph.lineCount; index += 1) yield { placed, index };
}

function samePlacement(left: PlacedParagraph, right: PlacedParagraph): boolean {
  return (
    left === right ||
    (left.paragraph === right.paragraph &&
      left.origin.source === right.origin.source &&
      left.origin.display === right.origin.display &&
      left.origin.graphemes === right.origin.graphemes)
  );
}

function sameSlots(left: PageSlots<PlacedLine>, right: PageSlots<PlacedLine>): boolean {
  return (
    left.length === right.length &&
    left.every((stage, stageIndex) => {
      const other = right[stageIndex];
      return (
        other !== undefined &&
        stage.length === other.length &&
        stage.every((line, position) => {
          const counterpart = other[position];
          if (line === null || counterpart === null || counterpart === undefined)
            return line === counterpart;
          return line.index === counterpart.index && samePlacement(line.placed, counterpart.placed);
        })
      );
    })
  );
}

/**
 * ページの中身を、最初に読まれたときに作る。
 *
 * 10 万字の原稿では字ごとの位置だけで数十万個のオブジェクトになるが、編集のたびに読まれるのは
 * 表示中の数ページだけである。普通のプロパティとして列挙も複製もできる。
 */
function pageOf(slots: PageSlots<PlacedLine>): NovelPage {
  let range: ManuscriptRange | null | undefined;
  let stages: readonly NovelStage[] | undefined;
  return {
    get range() {
      range ??= ManuscriptRange.merge(
        slots.flatMap((stage) =>
          stage.map((line) =>
            line === null ? null : PlacedParagraph.rangeAt(line.placed, line.index),
          ),
        ),
      );
      return range;
    },
    get stages() {
      stages ??= slots.map((stage) =>
        NovelStage.of(
          stage.map((line) =>
            line === null
              ? NovelLine.padding()
              : (PlacedParagraph.lineAt(line.placed, line.index) ?? NovelLine.padding()),
          ),
        ),
      );
      return stages;
    },
  };
}

const assembledLayouts = new WeakMap<NovelLayout, AssembledLayout>();

/**
 * レイアウトの元になった段落の並び。組み込みのコンポーザーが作ったものでなければ `undefined`。
 */
export function assembledOf(layout: NovelLayout): AssembledLayout | undefined {
  return assembledLayouts.get(layout);
}

export function assembleLayout(
  paragraphs: readonly PlacedParagraph[],
  characters: number,
  settings: NovelCompositionSettings,
  previous?: AssembledLayout,
): AssembledLayout {
  const pages = paginateManuscript(placedLines(paragraphs), settings).map(
    (slots, index): AssembledPage => {
      const reusable = previous?.pages[index];
      return reusable !== undefined && sameSlots(reusable.slots, slots)
        ? reusable
        : { slots, page: pageOf(slots) };
    },
  );
  const assembled: AssembledLayout = {
    paragraphs,
    pages,
    layout: NovelLayout.trust({
      pages: pages.map(({ page }) => page),
      geometry: ManuscriptGeometry.of(settings.flow, settings.appearance, settings.page),
      stats: { chars: characters, sourceLines: paragraphs.length, pages: pages.length },
    }),
  };
  assembledLayouts.set(assembled.layout, assembled);
  return assembled;
}
