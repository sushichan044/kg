import type { JSONContent } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import type { Node, Schema } from "@tiptap/pm/model";

const LINE_BREAK = /\r\n?|\n/gu;

type SourceLine = Readonly<{ start: number; text: string }>;

function sourceLines(source: string): SourceLine[] {
  const lines: SourceLine[] = [];
  let start = 0;
  for (const lineBreak of source.matchAll(LINE_BREAK)) {
    lines.push({ start, text: source.slice(start, lineBreak.index) });
    start = lineBreak.index + lineBreak[0].length;
  }
  lines.push({ start, text: source.slice(start) });
  return lines;
}

/**
 * 原稿の 1 行を 1 段落にした、エディタの初期文書
 */
export function documentContent(source: string): JSONContent {
  return {
    type: "doc",
    content: sourceLines(source).map(({ text }) => ({
      type: "paragraph",
      content: text === "" ? [] : [{ type: "text", text }],
    })),
  };
}

export function sourceSlice(source: string, schema: Schema): Slice {
  const paragraphs = sourceLines(source).map(({ text }) =>
    schema.node("paragraph", null, text === "" ? undefined : schema.text(text)),
  );
  return Slice.maxOpen(Fragment.fromArray(paragraphs));
}

export function readSource(content: Fragment): string {
  return content.textBetween(0, content.size, "\n");
}

/**
 * 原稿のオフセットを文書の位置に変換する関数を返す
 * 文書が別の原稿のものなら、位置が対応しないので null を返す
 *
 * 文書の改行は LF にそろうが、オフセットは渡された原稿の改行のまま数える
 */
export function sourcePositionResolver(
  source: string,
  doc: Node,
): ((offset: number) => number) | null {
  const lines = sourceLines(source);
  if (lines.map(({ text }) => text).join("\n") !== readSource(doc.content)) return null;

  const starts: Array<Readonly<{ offset: number; position: number; length: number }>> = [];
  doc.forEach((_paragraph, position, index) => {
    const line = lines[index];
    if (line !== undefined)
      starts.push({ offset: line.start, position: position + 1, length: line.text.length });
  });

  return (offset) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if ((starts[middle]?.offset ?? 0) <= offset) low = middle;
      else high = middle - 1;
    }
    const line = starts[low];
    if (line === undefined) return 0;
    // CRLF の途中を指すオフセットは行末に寄せる
    return line.position + Math.min(offset - line.offset, line.length);
  };
}
