import type { Editor, JSONContent } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import type { Node, Schema } from "@tiptap/pm/model";

const LINE_BREAK = /\r\n?|\n/u;

/**
 * 原稿の 1 行を 1 段落にした、TipTap の文書を作る
 */
export function toManuscriptContent(source: string): JSONContent {
  return {
    type: "doc",
    content: source.split(LINE_BREAK).map((line) => ({
      type: "paragraph",
      content: line === "" ? [] : [{ type: "text", text: line }],
    })),
  };
}

export function sourceSlice(source: string, schema: Schema): Slice {
  const paragraphs = source
    .split(LINE_BREAK)
    .map((line) => schema.node("paragraph", null, line === "" ? undefined : schema.text(line)));
  return Slice.maxOpen(Fragment.fromArray(paragraphs));
}

/**
 * 原稿の連続した範囲と、それを表す文書の範囲
 * renderText で原稿になるノードは分割できないので、範囲の一部を指すオフセットもノード全体に対応させる
 */
type SourceSegment = Readonly<{
  start: number;
  length: number;
  position: number;
  atomSize: number | null;
}>;

type SourceMap = Readonly<{ source: string; segments: readonly SourceSegment[] }>;

type TextRenderer = (
  props: Readonly<{ node: Node; pos: number; parent: Node; index: number }>,
) => string;

/**
 * 文書を原稿として読む
 *
 * 本文を持つブロックを 1 行とし、そのほかのノードは TipTap の renderText に従う
 */
export function readManuscript(doc: Node): SourceMap {
  const segments: SourceSegment[] = [];
  let source = "";
  let started = false;
  const startLine = () => {
    if (started) source += "\n";
    started = true;
  };

  doc.descendants((node, position, parent, index) => {
    if (node.isText) {
      const text = node.text ?? "";
      segments.push({ start: source.length, length: text.length, position, atomSize: null });
      source += text;
      return false;
    }
    const renderText = node.type.spec["toText"] as TextRenderer | undefined;
    if (renderText === undefined || parent === null) {
      if (node.isTextblock) {
        startLine();
        // 空行を指すオフセットにも位置を対応させる
        segments.push({ start: source.length, length: 0, position: position + 1, atomSize: null });
      }
      return true;
    }
    if (node.isBlock) startLine();
    const text = renderText({ node, pos: position, parent, index });
    segments.push({
      start: source.length,
      length: text.length,
      position,
      atomSize: node.nodeSize,
    });
    source += text;
    return false;
  });
  return { source, segments };
}

/**
 * エディタの内容を原稿の文字列として取り出す 改行は LF になる
 */
export function getManuscriptSource(editor: Editor): string {
  return readManuscript(editor.state.doc).source;
}

/**
 * 条件を満たす最後の要素の添字を返す 条件は先頭側の要素だけが満たすものとする
 */
function lastIndexWhere<T>(items: readonly T[], matches: (item: T) => boolean): number {
  let low = -1;
  let high = items.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const item = items[middle];
    if (item !== undefined && matches(item)) low = middle;
    else high = middle - 1;
  }
  return low;
}

/**
 * 原稿の中の 1 か所 offset は source の中での位置
 */
export type SourcePosition = Readonly<{ source: string; offset: number }>;

/**
 * カーソルのある場所を、原稿の中での位置として読む
 */
export function readCaret(doc: Node, head: number): SourcePosition {
  const { source, segments } = readManuscript(doc);
  const segment = segments[lastIndexWhere(segments, ({ position }) => position <= head)];
  if (segment === undefined) return { source, offset: 0 };
  const distance = head - segment.position;
  // 分割できないノードは、手前か後ろのどちらかにしかカーソルを置けない
  const within = segment.atomSize !== null && distance > 0 ? segment.length : distance;
  return { source, offset: segment.start + Math.min(within, segment.length) };
}

export type PositionResolver = Readonly<{
  rangeAt: (start: number, end: number) => Readonly<{ from: number; to: number }>;
}>;

/**
 * 原稿のオフセットを文書の位置に変換する
 * 文書が別の原稿のものなら、位置が対応しないので null を返す
 *
 * 文書の改行は LF にそろうが、オフセットは渡された原稿の改行のまま数える
 */
export function resolvePositions(source: string, doc: Node): PositionResolver | null {
  const read = readManuscript(doc);
  if (source.replaceAll(/\r\n?/gu, "\n") !== read.source) return null;

  const crlf = Array.from(source.matchAll(/\r\n/gu), ({ index }) => index);
  const normalize = (offset: number) =>
    offset - lastIndexWhere(crlf, (index) => index < offset) - 1;

  const startPosition = (offset: number): number => {
    const segment = read.segments[lastIndexWhere(read.segments, ({ start }) => start <= offset)];
    if (segment === undefined) return 0;
    if (segment.atomSize === null)
      return segment.position + Math.min(offset - segment.start, segment.length);
    return offset < segment.start + segment.length
      ? segment.position
      : segment.position + segment.atomSize;
  };
  const endPosition = (offset: number): number => {
    const segment = read.segments[lastIndexWhere(read.segments, ({ start }) => start < offset)];
    if (segment === undefined) return startPosition(offset);
    if (segment.atomSize !== null) return segment.position + segment.atomSize;
    return segment.position + Math.min(offset - segment.start, segment.length);
  };

  return {
    rangeAt: (start, end) => {
      const from = startPosition(normalize(start));
      return start === end
        ? { from, to: from }
        : { from, to: Math.max(from, endPosition(normalize(end))) };
    },
  };
}
