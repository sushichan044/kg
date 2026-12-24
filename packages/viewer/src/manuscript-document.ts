import type { Editor, JSONContent } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import type { Node, Schema } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";

import type { SourcePosition } from "./source-point";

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
 * 文書の範囲を、原稿のテキストで置き換える 1 行に収まるなら、前後の文字の書式を引き継ぐ
 */
export function insertSource(tr: Transaction, from: number, to: number, text: string): void {
  if (LINE_BREAK.test(text)) tr.replace(from, to, sourceSlice(text, tr.doc.type.schema));
  // insertText に空文字列を渡すと、行の全体を消したときに段落まで無くなる
  else if (text === "") tr.delete(from, to);
  else tr.insertText(text, from, to);
}

function sharedLength(limit: number, matches: (index: number) => boolean): number {
  let length = 0;
  while (length < limit && matches(length)) length += 1;
  return length;
}

type Replacement = Readonly<{ start: number; end: number; text: string }>;

function replacementBetween(current: string, next: string, offset: number): Replacement {
  const limit = Math.min(current.length, next.length);
  const before = sharedLength(limit, (index) => current[index] === next[index]);
  const after = sharedLength(
    limit - before,
    (index) => current[current.length - 1 - index] === next[next.length - 1 - index],
  );
  return {
    start: offset + before,
    end: offset + current.length - after,
    text: next.slice(before, next.length - after),
  };
}

/**
 * 文書を原稿に合わせるための置き換え
 * 行数が同じなら行ごとに求めるので、離れた行を直しても、間の行には触れない
 * 行数が違えば、前後の同じ行を除いた、続きの行をまとめて置き換える
 */
function replacementsFor(current: string, next: string): readonly Replacement[] {
  const lines = current.split("\n");
  const nextLines = next.split("\n");
  if (lines.length === nextLines.length) {
    let offset = 0;
    return lines.flatMap((line, index) => {
      const start = offset;
      offset += line.length + 1;
      const nextLine = nextLines[index] ?? "";
      return line === nextLine ? [] : [replacementBetween(line, nextLine, start)];
    });
  }

  // 置き換える行も入れる行も空にならないよう、短いほうの 1 行は必ず残す
  const limit = Math.min(lines.length, nextLines.length) - 1;
  const before = sharedLength(limit, (index) => lines[index] === nextLines[index]);
  const after = sharedLength(
    limit - before,
    (index) => lines[lines.length - 1 - index] === nextLines[nextLines.length - 1 - index],
  );
  const start = lines.slice(0, before).reduce((offset, line) => offset + line.length + 1, 0);
  const replaced = lines.slice(before, lines.length - after).join("\n");
  return [
    {
      start,
      end: start + replaced.length,
      text: nextLines.slice(before, nextLines.length - after).join("\n"),
    },
  ];
}

/**
 * 文書の内容を原稿に合わせる 変わらない部分には触れないので、カーソルや印の位置が保たれる
 */
export function replaceManuscript(tr: Transaction, source: string): void {
  const next = source.replaceAll(/\r\n?/gu, "\n");
  const current = readManuscript(tr.doc).source;
  if (current === next) return;
  const positions = resolvePositions(current, tr.doc);
  if (positions === null) return;
  // 後ろから置き換えると、前の置き換えの位置がずれない
  for (const { start, end, text } of replacementsFor(current, next).toReversed()) {
    // 範囲の終わりが空行にあっても、その行の中を指すよう、両端を別々に求める
    insertSource(tr, positions.rangeAt(start, start).from, positions.rangeAt(end, end).from, text);
  }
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
