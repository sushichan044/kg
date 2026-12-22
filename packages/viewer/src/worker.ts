import { ManuscriptResult } from "@sushichan044/kg-core";
import { createManuscriptSender } from "@sushichan044/kg-core/transfer";
import type { ManuscriptMessage } from "@sushichan044/kg-core/transfer";
import { exposeApi } from "kg-worker-rpc/worker";

import { createManuscriptPipeline } from "./manuscript-pipeline";
import type {
  ManuscriptFailure,
  ManuscriptInput,
  ProcessedManuscript,
} from "./manuscript-pipeline";

export type TransferredManuscript = Omit<ProcessedManuscript, "composed"> &
  Readonly<{ composed: ManuscriptMessage }>;

const pipeline = createManuscriptPipeline();
const sender = createManuscriptSender();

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
};

export type ManuscriptWorkerApi = typeof api;

exposeApi(api);
