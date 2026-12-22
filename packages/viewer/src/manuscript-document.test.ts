import { getSchema, Node as TipTapNode } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { expect, test } from "vite-plus/test";

import {
  readCaret,
  readManuscript,
  resolvePositions,
  toManuscriptContent,
} from "./manuscript-document";

// 利用者が原稿の記法を独自のノードで表す場合
const RubyNode = TipTapNode.create({
  name: "ruby",
  group: "inline",
  inline: true,
  atom: true,
  renderText: () => "[[rb:猫>ねこ]]",
});

const schema = getSchema([StarterKit, RubyNode]);

test.each([
  { name: "empty", source: "" },
  { name: "blank lines at both ends", source: "\n　前半\n\n　後半\n\n" },
  { name: "notation and emoji", source: "[[rb:猫>ねこ]]と😀。\n《《強調》》" },
])("reads back the same source: $name", ({ source }) => {
  const doc = Node.fromJSON(schema, toManuscriptContent(source));

  const read = readManuscript(doc);

  expect(read.source).toBe(source);
});

test("reads line breaks, nested blocks, marks, and custom nodes of the host schema", () => {
  const doc = Node.fromJSON(schema, {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "題" }] },
      {
        type: "blockquote",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "太", marks: [{ type: "bold" }] },
              { type: "text", text: "字" },
              { type: "hardBreak" },
              { type: "ruby" },
            ],
          },
        ],
      },
    ],
  });

  const { source } = readManuscript(doc);
  const positions = resolvePositions(source, doc);

  expect(source).toBe("題\n太字\n[[rb:猫>ねこ]]");
  expect.assert(positions !== null);
  const bold = positions.rangeAt(source.indexOf("太"), source.indexOf("字") + 1);
  expect(doc.textBetween(bold.from, bold.to)).toBe("太字");
  // 記法の一部への指摘は、それを表すノード全体を指す
  const ruby = positions.rangeAt(source.indexOf("猫"), source.indexOf("猫") + 1);
  expect(doc.nodeAt(ruby.from)?.type.name).toBe("ruby");
  expect(ruby.to - ruby.from).toBe(1);
});

test.each([
  { name: "LF", lineBreak: "\n" },
  { name: "CRLF", lineBreak: "\r\n" },
])("resolves offsets across blank lines and UTF-16 pairs with $name", ({ lineBreak }) => {
  const source = ["　😀です。", "", "", "修正する。"].join(lineBreak);
  const doc = Node.fromJSON(schema, toManuscriptContent(source));
  const start = source.indexOf("修正");

  const positions = resolvePositions(source, doc);

  expect.assert(positions !== null);
  const range = positions.rangeAt(start, start + 2);
  expect(doc.textBetween(range.from, range.to)).toBe("修正");
  const end = doc.content.size - 1;
  expect(positions.rangeAt(source.length, source.length)).toEqual({ from: end, to: end });
});

test("does not resolve offsets of another source", () => {
  const doc = Node.fromJSON(schema, toManuscriptContent("編集後の原稿"));

  const positions = resolvePositions("編集前の原稿", doc);

  expect(positions).toBeNull();
});

test.each([
  { name: "blank lines at both ends", source: "\n　前半\n\n　後半\n\n" },
  { name: "notation", source: "[[rb:猫>ねこ]]と犬。\n《《強調》》" },
])("reads the caret at every offset: $name", ({ source }) => {
  const doc = Node.fromJSON(schema, toManuscriptContent(source));
  const positions = resolvePositions(source, doc);
  expect.assert(positions !== null);
  const offsets = Array.from({ length: source.length + 1 }, (_, offset) => offset);

  const carets = offsets.map((offset) => readCaret(doc, positions.rangeAt(offset, offset).from));

  expect(carets).toEqual(offsets.map((offset) => ({ source, offset })));
});

test("reads the caret on either side of a custom notation node", () => {
  const doc = schema.node("doc", null, [
    schema.node("paragraph", null, [schema.text("前"), schema.node("ruby"), schema.text("後")]),
  ]);

  const before = readCaret(doc, 2);
  const after = readCaret(doc, 3);

  expect(before.offset).toBe("前".length);
  expect(after.offset).toBe("前[[rb:猫>ねこ]]".length);
});
