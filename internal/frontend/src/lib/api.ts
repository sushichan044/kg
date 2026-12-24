import * as v from "valibot";

import { decodeText } from "./decode-text";

const FileEntrySchema = v.pipe(v.strictObject({ id: v.string(), path: v.string() }), v.readonly());

const FileEntriesSchema = v.pipe(v.array(FileEntrySchema), v.readonly());

export type FileEntry = v.InferOutput<typeof FileEntrySchema>;

export type FileContent = Readonly<{
  // 改行は LF にそろえてある 保存すると、サーバーが元のファイルの改行に戻す
  source: string;
  // 保存のときに、編集のもとにした版として送り返す null のファイルは UTF-8 ではなく、保存できない
  revision: string | null;
}>;

export type SaveResult =
  | Readonly<{ kind: "saved"; revision: string }>
  // 読んだあとにファイルが変わっていて、保存されなかった
  | Readonly<{ kind: "changed" }>
  // ほかのアプリがファイルを開いたままなので、置き換えられなかった Windows だけで起きる
  | Readonly<{ kind: "in-use" }>;

// 原稿を作るか名前を変えたときに、断られた理由 画面にそのまま出す
export type CatalogChange =
  | Readonly<{ kind: "changed"; file: FileEntry }>
  | Readonly<{ kind: "refused"; reason: string }>;

const REFUSALS: Readonly<Record<number, string>> = {
  400: 'この名前は使えません。先頭の「.」と、半角の \\ / : * ? " < > | は使えません。',
  404: "ファイルかフォルダーが見つかりませんでした。",
  409: "同じ名前のファイルがあります。",
};

async function changeCatalog(url: string, body: unknown): Promise<CatalogChange> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    return { kind: "refused", reason: REFUSALS[res.status] ?? "ファイルを変更できませんでした。" };
  }
  return { kind: "changed", file: v.parse(FileEntrySchema, await res.json()) };
}

/**
 * Beside と同じフォルダーに空の原稿を作る beside が null なら、開いているフォルダーに作る
 */
export function createFile(name: string, beside: string | null): Promise<CatalogChange> {
  return changeCatalog("/_/api/files", { name, beside: beside ?? "" });
}

/**
 * 同じフォルダーの中で名前を変える id も変わる
 */
export function renameFile(id: string, name: string): Promise<CatalogChange> {
  return changeCatalog(`/_/api/files/${encodeURIComponent(id)}/rename`, { name });
}

const contentUrl = (id: string) => `/_/api/files/${encodeURIComponent(id)}/content`;

export async function fetchFiles(): Promise<readonly FileEntry[]> {
  const res = await fetch("/_/api/files");
  if (!res.ok) {
    throw new Error(`failed to list files: ${res.status}`);
  }

  const body: unknown = await res.json();
  const entries = v.safeParse(FileEntriesSchema, body);
  if (!entries.success) {
    throw new Error("file list response did not match the expected shape");
  }

  return entries.output;
}

export async function fetchContent(id: string): Promise<FileContent> {
  const res = await fetch(contentUrl(id));
  if (!res.ok) {
    throw new Error(`failed to read file: ${res.status}`);
  }

  return {
    source: decodeText(await res.arrayBuffer()).replaceAll(/\r\n?/gu, "\n"),
    revision: res.headers.get("ETag"),
  };
}

export async function saveContent(
  id: string,
  source: string,
  revision: string,
): Promise<SaveResult> {
  const res = await fetch(contentUrl(id), {
    method: "PUT",
    headers: { "Content-Type": "text/plain; charset=utf-8", "If-Match": revision },
    body: source,
  });
  if (res.status === 412) return { kind: "changed" };
  if (res.status === 423) return { kind: "in-use" };
  if (!res.ok) {
    throw new Error(`failed to save file: ${res.status}`);
  }

  const saved = res.headers.get("ETag");
  if (saved === null) {
    throw new Error("save response did not name the new revision");
  }
  return { kind: "saved", revision: saved };
}
