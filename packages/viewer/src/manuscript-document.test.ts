import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { expect, test } from "vite-plus/test";

import { documentContent, readSource, sourcePositionResolver } from "./manuscript-document";
import { manuscriptKit } from "./manuscript-kit";

const schema = getSchema(manuscriptKit);

function documentOf(source: string): Node {
  return Node.fromJSON(schema, documentContent(source));
}

test.each([
  { name: "empty", source: "" },
  { name: "blank lines at both ends", source: "\n　前半\n\n　後半\n\n" },
  { name: "notation and emoji", source: "[[rb:猫>ねこ]]と😀。\n《《強調》》" },
])("reads back the same source: $name", ({ source }) => {
  const doc = documentOf(source);

  const read = readSource(doc.content);

  expect(read).toBe(source);
});

test.each([
  { name: "LF", lineBreak: "\n" },
  { name: "CRLF", lineBreak: "\r\n" },
])("resolves source offsets across blank lines and UTF-16 pairs with $name", ({ lineBreak }) => {
  const source = ["　😀です。", "", "修正する。"].join(lineBreak);
  const doc = documentOf(source);
  const start = source.indexOf("修正");

  const positionAt = sourcePositionResolver(source, doc);

  expect.assert(positionAt !== null);
  expect(doc.textBetween(positionAt(start), positionAt(start + 2))).toBe("修正");
  expect(positionAt(source.length)).toBe(doc.content.size - 1);
});

test("does not resolve offsets of another source", () => {
  const doc = documentOf("編集後の原稿");

  const positionAt = sourcePositionResolver("編集前の原稿", doc);

  expect(positionAt).toBeNull();
});
