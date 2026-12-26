import type { ParsedGrapheme } from "../parser/parsed-grapheme";
import { ParsedManuscript } from "../parser/parsed-manuscript";
import { ManuscriptRange } from "../range/manuscript-range";
import type { ComposedTextFrame } from "./composed-text-frame";
import { assembledOf, assembleLayout } from "./internal/assemble-layout";
import type { AssembledLayout } from "./internal/assemble-layout";
import type { ComposedParagraph, PlacedParagraph } from "./internal/composed-paragraph";
import { LineEncoding } from "./internal/line-encoding";
import type { NovelComposedManuscript } from "./novel-composer";

const GRAPHEME_FIELDS = 4;
const PLACEMENT_FIELDS = 4;

type EncodedParagraph = Readonly<{ lineCount: number; lines: string }>;

type ParagraphMessage = Readonly<{
  kind: "paragraphs";
  id: number;
  /**
   * 差分の元になった組版結果の番号。すべての段落を送ったときは `null`
   */
  base: number | null;
  composerId: NovelComposedManuscript["composerId"];
  settings: NovelComposedManuscript["settings"];
  parsed: Omit<ParsedManuscript, "graphemes">;
  /**
   * 書記素ごとに、ソースの始まりと終わり、表示用テキストの始まりと終わり
   */
  graphemes: Uint32Array<ArrayBuffer>;
  /**
   * 段落ごとに、段落の番号と、ソース・表示用テキスト・書記素の原点。番号は、受け取り済みの段落のあとに
   * `fresh` を続けた並びを指す
   */
  placements: Uint32Array<ArrayBuffer>;
  characters: number;
  frames: readonly ComposedTextFrame[];
  fresh: readonly EncodedParagraph[];
}>;

/**
 * 組版結果を別のスレッドへ渡すためのメッセージ。structured clone で渡せる。中身は公開の契約ではない。
 */
export type ManuscriptMessage =
  | ParagraphMessage
  | Readonly<{ kind: "whole"; composed: NovelComposedManuscript }>;

export type ManuscriptSender = Readonly<{
  /**
   * `known` には、受け取る側の `ManuscriptReceiver.known` を渡す。直前に送ったものと同じなら、
   * 変わった段落だけを送る。
   */
  send: (composed: NovelComposedManuscript, known: number | null) => ManuscriptMessage;
}>;

export type ManuscriptReceiver = Readonly<{
  /**
   * 最後に受け取った組版結果の番号
   */
  known: () => number | null;
  receive: (message: ManuscriptMessage) => NovelComposedManuscript;
}>;

function encodeGraphemes(graphemes: readonly ParsedGrapheme[]): Uint32Array<ArrayBuffer> {
  const encoded = new Uint32Array(graphemes.length * GRAPHEME_FIELDS);
  let at = 0;
  for (const { range } of graphemes) {
    encoded[at] = range.source.start;
    encoded[at + 1] = range.source.end;
    encoded[at + 2] = range.display.start;
    encoded[at + 3] = range.display.end;
    at += GRAPHEME_FIELDS;
  }
  return encoded;
}

function decodeGraphemes(encoded: Uint32Array, displayText: string): ParsedGrapheme[] {
  return Array.from({ length: encoded.length / GRAPHEME_FIELDS }, (_, index) => {
    const at = index * GRAPHEME_FIELDS;
    const display = { start: encoded[at + 2] ?? 0, end: encoded[at + 3] ?? 0 };
    return {
      value: displayText.slice(display.start, display.end),
      range: ManuscriptRange.derive({
        source: { start: encoded[at] ?? 0, end: encoded[at + 1] ?? 0 },
        display,
        graphemes: { start: index, end: index + 1 },
      }),
    };
  });
}

function decodeParsed({ parsed, graphemes }: ParagraphMessage): ParsedManuscript {
  let decoded: readonly ParsedGrapheme[] | undefined;
  return ParsedManuscript.trust({
    ...parsed,
    get graphemes() {
      decoded ??= decodeGraphemes(graphemes, parsed.displayText);
      return decoded;
    },
  });
}

function decodeParagraph({ lineCount, lines }: EncodedParagraph): ComposedParagraph {
  let encoded: string | null = lines;
  let decoded: ComposedParagraph["lines"] = [];
  return {
    lineCount,
    get lines() {
      if (encoded !== null) {
        decoded = LineEncoding.decode(encoded);
        encoded = null;
      }
      return decoded;
    },
  };
}

/**
 * 直前に送った原稿を 1 つだけ覚える。`createManuscriptReceiver` と対にして、原稿ごとに 1 組ずつ作る。
 * 複数の原稿で共有しても正しく渡るが、毎回すべての段落を送る。
 */
export function createManuscriptSender(): ManuscriptSender {
  let sent: Readonly<{ id: number; indexes: ReadonlyMap<ComposedParagraph, number> }> | null = null;
  let nextId = 0;

  return {
    send: (composed, known) => {
      const assembled = assembledOf(composed.layout);
      if (assembled === undefined) return { kind: "whole", composed };

      const { source, displayText, annotations, graphemes } = composed.parsed;
      const reusable = sent?.id === known ? sent : null;
      const base: ReadonlyMap<ComposedParagraph, number> = reusable?.indexes ?? new Map();
      const added = new Map<ComposedParagraph, number>();
      const fresh: EncodedParagraph[] = [];
      const placements = new Uint32Array(assembled.paragraphs.length * PLACEMENT_FIELDS);
      const indexes = new Map<ComposedParagraph, number>();
      for (const [position, { paragraph, origin }] of assembled.paragraphs.entries()) {
        let index = base.get(paragraph) ?? added.get(paragraph);
        if (index === undefined) {
          index = base.size + fresh.length;
          added.set(paragraph, index);
          fresh.push({
            lineCount: paragraph.lineCount,
            lines: LineEncoding.encode(paragraph.lines),
          });
        }
        if (!indexes.has(paragraph)) indexes.set(paragraph, indexes.size);
        placements.set(
          [index, origin.source, origin.display, origin.graphemes],
          position * PLACEMENT_FIELDS,
        );
      }
      const id = nextId;
      nextId += 1;
      sent = { id, indexes };
      return {
        kind: "paragraphs",
        id,
        base: reusable?.id ?? null,
        composerId: composed.composerId,
        settings: composed.settings,
        parsed: { source, displayText, annotations },
        graphemes: encodeGraphemes(graphemes),
        placements,
        characters: composed.layout.stats.chars,
        frames: composed.layout.frames,
        fresh,
      };
    },
  };
}

/**
 * 最後に受け取った原稿を 1 つだけ覚える。対になる `createManuscriptSender` からのメッセージだけを渡す。
 */
export function createManuscriptReceiver(): ManuscriptReceiver {
  let received: Readonly<{
    id: number;
    paragraphs: readonly ComposedParagraph[];
    assembled: AssembledLayout;
  }> | null = null;

  return {
    known: () => received?.id ?? null,
    receive: (message) => {
      if (message.kind === "whole") return message.composed;
      const base = message.base === null ? null : received;
      if ((base?.id ?? null) !== message.base)
        throw new Error("The manuscript message does not follow the last received one");
      const available = [...(base?.paragraphs ?? []), ...message.fresh.map(decodeParagraph)];
      const { placements, settings, characters, frames } = message;
      const placed: PlacedParagraph[] = [];
      for (let at = 0; at < placements.length; at += PLACEMENT_FIELDS) {
        const paragraph = available[placements[at] ?? -1];
        if (paragraph === undefined) throw new Error("The manuscript message is out of order");
        placed.push({
          paragraph,
          origin: {
            source: placements[at + 1] ?? 0,
            display: placements[at + 2] ?? 0,
            graphemes: placements[at + 3] ?? 0,
          },
        });
      }
      const assembled = assembleLayout(placed, frames, characters, settings, base?.assembled);
      received = {
        id: message.id,
        paragraphs: [...new Set(placed.map(({ paragraph }) => paragraph))],
        assembled,
      };
      return {
        composerId: message.composerId,
        parsed: decodeParsed(message),
        settings,
        layout: assembled.layout,
      };
    },
  };
}
