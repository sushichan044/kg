import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { EditorView } from "@tiptap/pm/view";

import { trackComposition } from "./composition-tracker";
import type { ManuscriptNotation } from "./manuscript-pipeline";
import { findNotations } from "./notation-spans";

type DocumentRange = Readonly<{ from: number; to: number }>;

const markersKey = new PluginKey<DecorationSet>("kgvNotationMarkers");

function markersIn(doc: Node, { from, to }: DocumentRange, notation: ManuscriptNotation) {
  const markers: Decoration[] = [];
  doc.nodesBetween(from, to, (node, position) => {
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, "", "\uFFFC");
    // 行の文字と文書の位置が 1 対 1 に対応しない行には、印を付けない
    if (text.length !== node.content.size) return false;
    const origin = position + 1;
    for (const { start, end, slots } of findNotations(text, notation)) {
      const edges = [start, ...slots.flatMap((slot) => [slot.start, slot.end]), end];
      for (let index = 0; index < edges.length; index += 2) {
        const markerStart = edges[index] ?? end;
        const markerEnd = edges[index + 1] ?? end;
        if (markerStart < markerEnd)
          markers.push(
            Decoration.inline(origin + markerStart, origin + markerEnd, {
              class: "kgv-editor-notation",
            }),
          );
      }
    }
    return false;
  });
  return markers;
}

function rebuild(
  current: DecorationSet,
  doc: Node,
  range: DocumentRange,
  notation: ManuscriptNotation,
): DecorationSet {
  const from = doc.resolve(range.from);
  const to = doc.resolve(range.to);
  const lines = {
    from: from.depth === 0 ? from.pos : from.start(),
    to: to.depth === 0 ? to.pos : to.end(),
  };
  // find は端が接するだけの印も返すので、範囲の外の印を除く
  const stale = current
    .find(lines.from, lines.to)
    .filter((marker) => marker.from >= lines.from && marker.to <= lines.to);
  return current.remove(stale).add(doc, markersIn(doc, lines, notation));
}

function changedRanges({ mapping }: Transaction): DocumentRange[] {
  return mapping.maps.flatMap((map, index) => {
    const rest = mapping.slice(index + 1);
    const ranges: DocumentRange[] = [];
    map.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
      ranges.push({ from: rest.map(newStart, -1), to: rest.map(newEnd, 1) });
    });
    return ranges;
  });
}

function wholeDocument({ doc }: Pick<EditorState, "doc">): DocumentRange {
  return { from: 0, to: doc.content.size };
}

/**
 * 記法が変わったときに、印をすべて付け直す
 */
export function refreshNotationMarkers(transaction: Transaction): void {
  transaction.setMeta(markersKey, wholeDocument(transaction)).setMeta("addToHistory", false);
}

/**
 * 記法の記号に印を付け、本文より薄く表示できるようにする
 */
export function notationMarkersPlugin(
  getView: () => EditorView,
  getNotation: () => ManuscriptNotation,
): Plugin<DecorationSet> {
  const composition = trackComposition(() => {
    const view = getView();
    const { from, to } = view.state.selection;
    view.dispatch(view.state.tr.setMeta(markersKey, { from, to }).setMeta("addToHistory", false));
  });
  return new Plugin<DecorationSet>({
    key: markersKey,
    state: {
      init: (_config, state) =>
        DecorationSet.create(state.doc, markersIn(state.doc, wholeDocument(state), getNotation())),
      apply(transaction, current) {
        const { doc, docChanged, mapping } = transaction;
        const mapped = docChanged ? current.map(mapping, doc) : current;
        const refresh = transaction.getMeta(markersKey) as DocumentRange | undefined;
        if (refresh !== undefined) return rebuild(mapped, doc, refresh, getNotation());
        // 変換中に DOM を作り替えると IME の変換が途切れるので、確定を待つ
        if (!docChanged || composition.isActive()) return mapped;
        return changedRanges(transaction).reduce(
          (markers, range) => rebuild(markers, doc, range, getNotation()),
          mapped,
        );
      },
    },
    props: {
      decorations: (state) => markersKey.getState(state),
      handleDOMEvents: composition.handleDOMEvents,
    },
    view: () => ({ destroy: composition.dispose }),
  });
}
