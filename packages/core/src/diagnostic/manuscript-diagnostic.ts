import * as v from "valibot";

import { readonlyObject } from "../internal/schema";
import { ManuscriptRange } from "../range/manuscript-range";
import { SourcePosition } from "../range/source-position";
import { TextEdit } from "../range/text-edit";
import { DiagnosticOrigin } from "./diagnostic-origin";
import { DiagnosticSeverity } from "./diagnostic-severity";

const ManuscriptDiagnosticSchema = readonlyObject({
  id: v.string(),
  origin: DiagnosticOrigin.schema,
  severity: DiagnosticSeverity.schema,
  message: v.string(),
  range: ManuscriptRange.schema,
  location: readonlyObject({ start: SourcePosition.schema, end: SourcePosition.schema }),
  /**
   * まとめて適用してよい修正。
   */
  fix: v.optional(TextEdit.schema),
  /**
   * 正しいかどうかを書き手が確かめてから適用する修正。
   */
  suggestion: v.optional(TextEdit.schema),
});

/**
 * 指摘 1 件。3 つの座標系にまたがる範囲と、ビューアーが表示する行・列の両方を持つ。
 */
export type ManuscriptDiagnostic = v.InferOutput<typeof ManuscriptDiagnosticSchema>;

type ManuscriptDiagnosticInput = Readonly<{
  source: string;
  origin: DiagnosticOrigin;
  severity: DiagnosticSeverity;
  code: string;
  message: string;
  range: ManuscriptRange;
  fix?: TextEdit | null;
  suggestion?: TextEdit | null;
}>;

export const ManuscriptDiagnostic = {
  schema: ManuscriptDiagnosticSchema,

  of: ({
    source,
    origin,
    severity,
    code,
    message,
    range,
    fix = null,
    suggestion = null,
  }: ManuscriptDiagnosticInput): ManuscriptDiagnostic => ({
    id: `${origin.kind}:${origin.id}:${code}:${range.source.start}:${range.source.end}`,
    origin,
    severity,
    message,
    range,
    location: {
      start: SourcePosition.at(source, range.source.start),
      end: SourcePosition.at(source, range.source.end),
    },
    ...(fix === null ? {} : { fix }),
    ...(suggestion === null ? {} : { suggestion }),
  }),

  /**
   * 表示用の安定した順序。ソースの範囲、次に生成元のプラグインの順に並べる。
   */
  compare: (left: ManuscriptDiagnostic, right: ManuscriptDiagnostic): number =>
    left.range.source.start - right.range.source.start ||
    left.range.source.end - right.range.source.end ||
    left.origin.id.localeCompare(right.origin.id),
} as const;
