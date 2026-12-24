import { expect, test as base, vi } from "vite-plus/test";

import { Draft, Drafts } from "./draft";
import { fetchContent } from "./lib/api";

// 保存の API と同じ約束で応答する、メモリー上のファイル
class Disk {
  content = "一行目\n二行目";
  editable = true;
  failing = false;
  // ほかのアプリが開いているあいだ、Windows では置き換えられない
  inUse = false;
  // 応答を待たせているあいだの、保存と読み込みの重なりを試すために使う
  putGate: Promise<void> | null = null;
  getGate: Promise<void> | null = null;
  readonly saved: string[] = [];

  revision(): string | null {
    return this.editable ? `"${encodeURIComponent(this.content)}"` : null;
  }

  readonly fetch = async (_url: string, init?: RequestInit): Promise<Response> => {
    if (this.failing) return new Response("unavailable", { status: 500 });
    if (init?.method === "PUT") {
      if (new Headers(init.headers).get("If-Match") !== this.revision())
        return new Response("changed", { status: 412 });
      if (this.inUse) return new Response("in use", { status: 423 });
      expect.assert(typeof init.body === "string");
      this.content = init.body;
      this.saved.push(init.body);
      const revision = this.revision();
      if (this.putGate !== null) await this.putGate;
      return new Response(null, {
        status: 204,
        headers: revision === null ? {} : { ETag: revision },
      });
    }
    const { content } = this;
    const revision = this.revision();
    if (this.getGate !== null) await this.getGate;
    return new Response(content, { headers: revision === null ? {} : { ETag: revision } });
  };
}

const FILE = { id: "novel", path: "novel.txt" };

const test = base.extend<{ disk: Disk; draft: Draft }>({
  disk: async ({}, use) => {
    vi.useFakeTimers();
    const disk = new Disk();
    vi.stubGlobal("fetch", disk.fetch);
    await use(disk);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  },
  draft: async ({ disk: _disk }, use) => {
    await use(new Draft(FILE.id, await fetchContent(FILE.id)));
  },
});

function gate() {
  let open = () => {};
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

test("saves once after the typing stops", async ({ disk, draft }) => {
  draft.edit("書");
  await vi.advanceTimersByTimeAsync(500);
  draft.edit("書いた");
  expect(draft.getSnapshot().save).toBe("unsaved");

  await vi.advanceTimersByTimeAsync(800);

  expect(disk.saved).toEqual(["書いた"]);
  expect(draft.getSnapshot()).toMatchObject({ save: "saved", source: "書いた" });
});

test("saves an edit made while the previous save is running", async ({ disk, draft }) => {
  const { promise, open } = gate();
  disk.putGate = promise;
  draft.edit("先の編集");
  await vi.advanceTimersByTimeAsync(800);
  expect(draft.getSnapshot().save).toBe("saving");

  draft.edit("後の編集");
  disk.putGate = null;
  open();
  await vi.advanceTimersByTimeAsync(800);

  expect(disk.saved).toEqual(["先の編集", "後の編集"]);
  expect(draft.getSnapshot().save).toBe("saved");
});

test("imports an external change when there is no unsaved edit", async ({ disk, draft }) => {
  const imported: string[] = [];
  draft.subscribeImports((source) => imported.push(source));
  disk.content = "外部の変更";

  await draft.reload();

  expect(imported).toEqual(["外部の変更"]);
  expect(draft.source).toBe("外部の変更");
  expect(draft.getSnapshot()).toEqual({ save: "saved", source: "外部の変更", imports: 1 });
});

test("does not take its own save for an external change", async ({ draft }) => {
  draft.edit("書いた");
  await draft.flush();

  await draft.reload();

  expect(draft.getSnapshot()).toMatchObject({ save: "saved", imports: 0 });
});

test("ignores a read that started before a save finished", async ({ disk, draft }) => {
  const { promise, open } = gate();
  disk.getGate = promise;
  const reading = draft.reload();
  draft.edit("書いた");
  await draft.flush();

  open();
  await reading;

  expect(draft.source).toBe("書いた");
  expect(draft.getSnapshot()).toMatchObject({ save: "saved", imports: 0 });
});

test("asks which one to keep when both sides changed, and saves neither", async ({
  disk,
  draft,
}) => {
  draft.edit("画面の編集");
  disk.content = "外部の変更";

  await vi.advanceTimersByTimeAsync(800);
  draft.edit("画面の編集の続き");
  await vi.advanceTimersByTimeAsync(5000);

  expect(draft.getSnapshot().save).toBe("conflict");
  expect(draft.source).toBe("画面の編集の続き");
  expect(disk.content).toBe("外部の変更");
});

test("keeps the edit on screen when it is chosen", async ({ disk, draft }) => {
  draft.edit("画面の編集");
  disk.content = "外部の変更";
  await draft.reload();
  expect(draft.getSnapshot().save).toBe("conflict");

  await draft.keepDraft();

  expect(disk.content).toBe("画面の編集");
  expect(draft.getSnapshot().save).toBe("saved");
});

test("takes the external change when it is chosen", async ({ disk, draft }) => {
  draft.edit("画面の編集");
  disk.content = "外部の変更";
  await draft.reload();

  draft.takeExternal();
  await vi.advanceTimersByTimeAsync(5000);

  expect(draft.source).toBe("外部の変更");
  expect(disk.saved).toEqual([]);
  expect(draft.getSnapshot()).toMatchObject({ save: "saved", source: "外部の変更" });
});

test("asks again when the file changes once more after the choice was shown", async ({
  disk,
  draft,
}) => {
  draft.edit("画面の編集");
  disk.content = "外部の変更";
  await draft.reload();
  disk.content = "外部の二度目の変更";

  await draft.keepDraft();

  expect(draft.getSnapshot().save).toBe("conflict");
  expect(disk.content).toBe("外部の二度目の変更");
});

test("resumes saving when the external change is undone", async ({ disk, draft }) => {
  const original = disk.content;
  draft.edit("画面の編集");
  disk.content = "外部の変更";
  await draft.reload();
  disk.content = original;

  await draft.reload();
  await vi.advanceTimersByTimeAsync(800);

  expect(disk.content).toBe("画面の編集");
  expect(draft.getSnapshot().save).toBe("saved");
});

test("keeps the edit after a failed save and saves it on the next attempt", async ({
  disk,
  draft,
}) => {
  disk.failing = true;
  draft.edit("書いた");
  await vi.advanceTimersByTimeAsync(800);
  expect(draft.getSnapshot().save).toBe("failed");
  expect(draft.hasUnsavedEdit).toBe(true);
  disk.failing = false;

  await draft.flush();

  expect(disk.content).toBe("書いた");
  expect(draft.getSnapshot().save).toBe("saved");
});

test("keeps the edit while another program has the file open, and saves it later", async ({
  disk,
  draft,
}) => {
  disk.inUse = true;
  draft.edit("書いた");
  await vi.advanceTimersByTimeAsync(800);
  expect(draft.getSnapshot()).toMatchObject({ save: "in-use", source: "書いた" });
  disk.inUse = false;

  await draft.flush();

  expect(disk.content).toBe("書いた");
  expect(draft.getSnapshot().save).toBe("saved");
});

test("does not edit a file that cannot be saved, but follows its changes", async ({ disk }) => {
  disk.editable = false;
  const draft = new Draft(FILE.id, await fetchContent(FILE.id));
  draft.edit("書いた");
  disk.content = "外部の変更";

  await draft.reload();

  expect(draft.getSnapshot()).toMatchObject({ save: "read-only", source: "外部の変更" });
  expect(disk.saved).toEqual([]);
});

test("does not rewrite a CRLF file that was only opened", async ({ disk }) => {
  disk.content = "一行目\r\n二行目";

  const draft = new Draft(FILE.id, await fetchContent(FILE.id));
  await draft.flush();

  expect(draft.source).toBe("一行目\n二行目");
  expect(disk.saved).toEqual([]);
});

test("hands back the unsaved edit when the file is opened again", async ({ disk }) => {
  const drafts = new Drafts();
  const draft = await drafts.open(FILE);
  draft.edit("書いた");
  disk.failing = true;

  const reopened = await drafts.open(FILE);

  expect(reopened).toBe(draft);
  expect(reopened.source).toBe("書いた");
  expect(drafts.hasUnsavedEdit).toBe(true);
});
