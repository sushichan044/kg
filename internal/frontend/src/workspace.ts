import { createSearchParams, replace } from "react-router";
import * as v from "valibot";

import type { Draft, Drafts } from "./draft";
import { createFile, fetchFiles, renameFile } from "./lib/api";
import type { FileEntry } from "./lib/api";
import { loadAppState, moveCredits, saveAppState } from "./lib/storage";

export const WORKSPACE_ROUTE_ID = "workspace";
export const FILE_QUERY_PARAM = "file";

type WorkspaceDocument =
  | Readonly<{ kind: "loaded"; file: FileEntry; draft: Draft }>
  | Readonly<{ kind: "failed"; file: FileEntry }>;

export type Workspace = Readonly<{
  files: readonly FileEntry[];
  // null は一覧が空で、開けるファイルが無いことを表す
  document: WorkspaceDocument | null;
  // 選択の保存に失敗したときだけ入る
  status: string;
}>;

export function searchWithFile(params: URLSearchParams, path: string): string {
  const next = createSearchParams(params);
  next.set(FILE_QUERY_PARAM, path);
  return `?${next.toString()}`;
}

function resolveSelectedFile(
  files: readonly FileEntry[],
  requestedPath: string | null,
): FileEntry | null {
  const preferredPath =
    requestedPath === null || requestedPath === "" ? loadAppState().selectedPath : requestedPath;
  return files.find((file) => file.path === preferredPath) ?? files[0] ?? null;
}

export async function loadWorkspace(
  request: Request,
  drafts: Drafts,
): Promise<Workspace | Response> {
  // ファイルを切り替えるときは、前のファイルの編集を待たせずに保存する
  void drafts.flush();

  // 一覧を取得できないときは例外のまま投げ、ルートの ErrorBoundary に表示を任せる
  const files = await fetchFiles();
  // 中断された読み込みの結果はルーターが捨てるので、古い一覧で選択を保存しないようここで止める
  request.signal.throwIfAborted();

  const url = new URL(request.url);
  const requestedPath = url.searchParams.get(FILE_QUERY_PARAM);
  const selected = resolveSelectedFile(files, requestedPath);
  if (requestedPath !== (selected?.path ?? null)) {
    if (selected === null) url.searchParams.delete(FILE_QUERY_PARAM);
    else url.searchParams.set(FILE_QUERY_PARAM, selected.path);
    return replace(`${url.pathname}${url.search}`);
  }

  const status = saveAppState({ version: 1, selectedPath: selected?.path ?? null })
    ? ""
    : "選択状態を保存できませんでした";
  if (selected === null) return { files, document: null, status };
  try {
    return {
      files,
      document: { kind: "loaded", file: selected, draft: await drafts.open(selected) },
      status,
    };
  } catch {
    return { files, document: { kind: "failed", file: selected }, status };
  }
}

const CatalogRequestSchema = v.variant("kind", [
  v.strictObject({ kind: v.literal("create"), name: v.string(), beside: v.nullable(v.string()) }),
  v.strictObject({ kind: v.literal("rename"), name: v.string(), id: v.string() }),
]);

export type CatalogRequest = v.InferOutput<typeof CatalogRequestSchema>;

export type CatalogRefusal = Readonly<{ reason: string }>;

/**
 * 原稿を作るか名前を変えて、そのファイルを開く
 *
 * ルートの action として動かす 実行中に届いた一覧の変更は、ルーターが完了まで読み直さない
 * そのため、名前が変わる途中で別のファイルが開くことはない
 */
export async function changeWorkspace(
  request: Request,
  drafts: Drafts,
): Promise<Response | CatalogRefusal> {
  const change = v.parse(CatalogRequestSchema, await request.json());
  if (change.kind === "rename" && !(await drafts.settle(change.id)))
    return { reason: "保存していない編集があるので、名前を変えられません。" };

  const result =
    change.kind === "create"
      ? await createFile(change.name, change.beside)
      : await renameFile(change.id, change.name);
  if (result.kind === "refused") return { reason: result.reason };

  if (change.kind === "rename" && result.file.id !== change.id) {
    drafts.forget(change.id);
    moveCredits(change.id, result.file.id);
  }
  const url = new URL(request.url);
  // action の宛先を示すためにルーターが付けるもので、画面の URL には残さない
  url.searchParams.delete("index");
  return replace(`${url.pathname}${searchWithFile(url.searchParams, result.file.path)}`);
}
