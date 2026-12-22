import { ManuscriptResult } from "@sushichan044/kg-core";
import { createManuscriptReceiver } from "@sushichan044/kg-core/transfer";
import type { ManuscriptReceiver } from "@sushichan044/kg-core/transfer";
import { connectWorker } from "kg-worker-rpc";
import type { WorkerClient } from "kg-worker-rpc";

import { createManuscriptPipeline } from "./manuscript-pipeline";
import type {
  BookOutcome,
  BookRequest,
  ManuscriptFailure,
  ManuscriptInput,
  ManuscriptOutcome,
} from "./manuscript-pipeline";
import type { ManuscriptWorkerApi } from "./worker";

/**
 * 利用者が作った Worker か、作り直せるようにするためのその生成関数
 */
export type ManuscriptWorkerSource = Worker | (() => Worker);

/**
 * 要求を 1 種類だけ処理するエンジン
 */
export type Engine<TInput, TProcessed, TFailure = ManuscriptFailure> = Readonly<{
  process: (input: TInput) => Promise<ManuscriptResult<TProcessed, TFailure>>;
  dispose: () => void;
}>;

export type ManuscriptEngine = Readonly<{
  process: (input: ManuscriptInput) => Promise<ManuscriptOutcome>;
  processBook: (request: BookRequest) => Promise<BookOutcome>;
  dispose: () => void;
}>;

// 利用者の Worker は、Comlink の proxy を解放すると Worker 側の待ち受けが外れて使い回せなくなる
// そのため解放せず、同じ Worker には同じクライアントを使う
// 受け取り側も Worker と対にする 差分は、その Worker から最後に受け取ったものに対して届く
type Channel = Readonly<{
  client: WorkerClient<ManuscriptWorkerApi>;
  receiver: ManuscriptReceiver;
  // 本の部分ごとに 1 つ持つ
  partReceivers: ManuscriptReceiver[];
}>;
const sharedChannels = new WeakMap<Worker, Channel>();
const deadWorkers = new WeakSet<Worker>();

function workerFailure(message: string): ManuscriptResult<never, ManuscriptFailure> {
  return ManuscriptResult.fail({ stage: "worker", message });
}

function describeCause(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function createMainThreadEngine(): ManuscriptEngine {
  return createManuscriptPipeline();
}

type Connection = Readonly<{
  worker: Worker;
  channel: Channel;
  // 死んだとき、待っているすべての要求を失敗にするために解決する
  died: Promise<string>;
  detach: () => void;
}>;

function connect(worker: Worker, owned: boolean): Connection {
  let resolve: (message: string) => void = () => {};
  const died = new Promise<string>((done) => {
    resolve = done;
  });
  // connectWorker は messageerror でも Worker を止めるので、error と同じく死んだものとして扱う
  const onError = (event: Event) => {
    deadWorkers.add(worker);
    if (event instanceof ErrorEvent && event.message !== "") resolve(event.message);
    else if (event.type === "messageerror") resolve("The worker could not read a message");
    else resolve("The worker failed to load");
  };
  worker.addEventListener("error", onError);
  worker.addEventListener("messageerror", onError);
  let channel = sharedChannels.get(worker);
  if (channel === undefined) {
    channel = {
      client: connectWorker<ManuscriptWorkerApi>(worker),
      receiver: createManuscriptReceiver(),
      partReceivers: [],
    };
    if (!owned) sharedChannels.set(worker, channel);
  }
  const shared = channel;
  return {
    worker,
    channel: shared,
    died,
    detach: () => {
      worker.removeEventListener("error", onError);
      worker.removeEventListener("messageerror", onError);
      if (owned) {
        shared.client[Symbol.dispose]();
      }
    },
  };
}

async function receiveFrom(
  { client, receiver }: Channel,
  input: ManuscriptInput,
): Promise<ManuscriptOutcome> {
  const outcome = await client.process(input, receiver.known());
  if (!outcome.ok) return outcome;
  return ManuscriptResult.succeed({
    ...outcome.value,
    composed: receiver.receive(outcome.value.composed),
  });
}

async function receiveBookFrom(
  { client, partReceivers }: Channel,
  request: BookRequest,
): Promise<BookOutcome> {
  const known = request.parts.map((_, index) => partReceivers[index]?.known() ?? null);
  const outcome = await client.processBook(request, known);
  if (!outcome.ok) return outcome;
  return ManuscriptResult.succeed({
    ...outcome.value,
    parts: outcome.value.parts.map((part, index) => {
      if (part.kind === "title-page") return part;
      const receiver = (partReceivers[index] ??= createManuscriptReceiver());
      return {
        kind: part.kind,
        opening: part.opening,
        composed: receiver.receive(part.composed),
      };
    }),
  });
}

/**
 * Worker に要求を送るエンジン
 * 関数を渡されたときは Worker が死ぬたびに次の要求で作り直し、Worker を渡されたときは作り直せない
 */
export function createWorkerEngine(source: ManuscriptWorkerSource): ManuscriptEngine {
  let connection: Connection | null = null;
  let disposed = false;

  const acquire = (): Connection | null => {
    if (connection !== null && !deadWorkers.has(connection.worker)) return connection;
    if (typeof source !== "function") {
      if (connection === null && !deadWorkers.has(source)) connection = connect(source, false);
      return connection !== null && !deadWorkers.has(connection.worker) ? connection : null;
    }
    connection?.detach();
    connection = connect(source(), true);
    return connection;
  };

  const run = async <TProcessed, TFailure>(
    receive: (channel: Channel) => Promise<ManuscriptResult<TProcessed, TFailure>>,
  ): Promise<ManuscriptResult<TProcessed, TFailure | ManuscriptFailure>> => {
    if (disposed) return workerFailure("The engine has been disposed");
    let current: Connection | null;
    try {
      current = acquire();
    } catch (cause) {
      return workerFailure(describeCause(cause));
    }
    if (current === null) return workerFailure("The worker is no longer available");
    try {
      const outcome = await Promise.race([
        receive(current.channel),
        current.died.then((message): never => {
          throw new Error(message);
        }),
      ]);
      return outcome;
    } catch (cause) {
      return workerFailure(describeCause(cause));
    }
  };

  return {
    process: async (input) => run((channel) => receiveFrom(channel, input)),
    processBook: async (request) => run((channel) => receiveBookFrom(channel, request)),
    dispose: () => {
      disposed = true;
      connection?.detach();
      connection = null;
    },
  };
}
