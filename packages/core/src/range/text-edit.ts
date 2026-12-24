import * as v from "valibot";

import { readonlyObject } from "../internal/schema";
import { SourceRange } from "./source-range";

const TextEditSchema = readonlyObject({ range: SourceRange.schema, text: v.string() });

/**
 * ソースの範囲を別のテキストに置き換える編集。長さ 0 の範囲は挿入を、空のテキストは削除を表す。
 */
export type TextEdit = v.InferOutput<typeof TextEditSchema>;

export const TextEdit = {
  schema: TextEditSchema,

  of: (start: number, end: number, text: string): TextEdit =>
    v.parse(TextEditSchema, { range: { start, end }, text }),
} as const;
