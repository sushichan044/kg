import { ManuscriptResult } from "@sushichan044/kg-core";
import { createManuscriptSender } from "@sushichan044/kg-core/transfer";
import type { ManuscriptMessage, ManuscriptSender } from "@sushichan044/kg-core/transfer";
import { exposeApi } from "kg-worker-rpc/worker";

import { createManuscriptPipeline } from "./manuscript-pipeline";
import type {
  BookFailure,
  BookRequest,
  ManuscriptFailure,
  ManuscriptInput,
  ProcessedBook,
  ProcessedManuscript,
} from "./manuscript-pipeline";

export type TransferredManuscript = Omit<ProcessedManuscript, "composed"> &
  Readonly<{ composed: ManuscriptMessage }>;

type ComposedPart = ProcessedBook["parts"][number];
type ComposedSection = Extract<ComposedPart, { kind: "section" }>;

export type TransferredBook = Omit<ProcessedBook, "parts"> &
  Readonly<{
    parts: ReadonlyArray<
      | Exclude<ComposedPart, ComposedSection>
      | (Omit<ComposedSection, "composed"> & Readonly<{ composed: ManuscriptMessage }>)
    >;
  }>;

const pipeline = createManuscriptPipeline();
const sender = createManuscriptSender();
// 本の部分ごとに 1 つ持つ 共有すると、毎回すべての段落を送ることになる
const partSenders: ManuscriptSender[] = [];

const api = {
  /**
   * `known` は、呼び出し側が最後に受け取った組版結果の番号。変わった段落だけを返すために使う
   */
  process: async (
    input: ManuscriptInput,
    known: number | null,
  ): Promise<ManuscriptResult<TransferredManuscript, ManuscriptFailure>> => {
    const outcome = await pipeline.process(input);
    if (!outcome.ok) return outcome;
    return ManuscriptResult.succeed({
      ...outcome.value,
      composed: sender.send(outcome.value.composed, known),
    });
  },

  /**
   * `known` は部分ごとの番号 意味は `process` と同じ
   */
  processBook: async (
    request: BookRequest,
    known: ReadonlyArray<number | null>,
  ): Promise<ManuscriptResult<TransferredBook, BookFailure>> => {
    const outcome = await pipeline.processBook(request);
    if (!outcome.ok) return outcome;
    return ManuscriptResult.succeed({
      ...outcome.value,
      parts: outcome.value.parts.map((part, index) => {
        if (part.kind === "title-page") return part;
        const partSender = (partSenders[index] ??= createManuscriptSender());
        return {
          kind: part.kind,
          opening: part.opening,
          composed: partSender.send(part.composed, known[index] ?? null),
        };
      }),
    });
  },
};

export type ManuscriptWorkerApi = typeof api;

exposeApi(api);
