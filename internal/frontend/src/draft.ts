import { fetchContent, saveContent } from "./lib/api";
import type { FileContent, FileEntry } from "./lib/api";

const SAVE_DELAY_MS = 800;

type SaveState =
  | "saved"
  // まだ保存していない編集がある
  | "unsaved"
  | "saving"
  | "failed"
  // ほかのアプリがファイルを開いたままで、保存できなかった
  | "in-use"
  // 保存していない編集があるのに、ファイルが外部で変わった どちらを残すか選ばれるまで保存しない
  | "conflict"
  // UTF-8 ではないファイルは、保存すると壊れるので編集させない
  | "read-only";

export type DraftSnapshot = Readonly<{
  save: SaveState;
  source: string;
  // 外部の変更を取り込むたびに増える
  imports: number;
}>;

/**
 * 1 つのファイルの編集中の本文と、ディスクの内容との関係を持つ
 */
export class Draft {
  readonly #id: string;
  readonly #listeners = new Set<() => void>();
  readonly #importListeners = new Set<(source: string) => void>();
  #disk: FileContent;
  // 選ばれるのを待っている、外部で変わった内容
  #external: FileContent | null = null;
  #snapshot: DraftSnapshot;
  #saving: Promise<void> | null = null;
  #saveTimer: ReturnType<typeof setTimeout> | undefined;
  // 読み込みと保存に振る通し番号 保存より前に始めた読み込みの結果を、外部の変更と取り違えないために使う
  #lastRequest = 0;
  #lastSync = 0;

  constructor(id: string, content: FileContent) {
    this.#id = id;
    this.#disk = content;
    this.#snapshot = {
      save: content.revision === null ? "read-only" : "saved",
      source: content.source,
      imports: 0,
    };
  }

  get source(): string {
    return this.#snapshot.source;
  }

  get hasUnsavedEdit(): boolean {
    return this.source !== this.#disk.source;
  }

  readonly getSnapshot = (): DraftSnapshot => this.#snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /**
   * 外部の変更を取り込んだときに、新しい本文を受け取る
   */
  subscribeImports(listener: (source: string) => void): () => void {
    this.#importListeners.add(listener);
    return () => {
      this.#importListeners.delete(listener);
    };
  }

  readonly edit = (source: string): void => {
    if (source === this.source || this.#snapshot.save === "read-only") return;
    this.#update({ source });
    if (this.#external !== null) return;
    this.#scheduleSave();
  };

  /**
   * 待ち時間を置かずに保存する
   */
  async flush(): Promise<void> {
    clearTimeout(this.#saveTimer);
    if (this.#saving !== null) await this.#saving;
    // 保存を待つあいだの編集で、次の保存が予約されている
    clearTimeout(this.#saveTimer);
    if (this.#external !== null || this.#snapshot.save === "read-only") return;
    if (!this.hasUnsavedEdit) {
      this.#update({ save: "saved" });
      return;
    }
    this.#saving ??= this.#save().finally(() => {
      this.#saving = null;
    });
    await this.#saving;
  }

  /**
   * ディスクの内容を読み直し、外部で変わっていれば取り込む
   */
  async reload(): Promise<void> {
    this.#lastRequest += 1;
    const request = this.#lastRequest;
    const content = await fetchContent(this.#id);
    // 保存が終われば、その変更の知らせでもう一度読み直される
    if (this.#saving !== null || request <= this.#lastSync) return;
    this.#lastSync = request;
    this.#receive(content);
  }

  /**
   * 外部の変更を捨てて、画面の本文を保存する
   */
  async keepDraft(): Promise<void> {
    if (this.#external === null) return;
    this.#disk = this.#external;
    this.#external = null;
    await this.flush();
  }

  /**
   * 画面の編集を捨てて、外部の変更を取り込む
   */
  takeExternal(): void {
    if (this.#external !== null) this.#import(this.#external);
  }

  #receive(content: FileContent): void {
    if (
      this.#external === null &&
      content.revision === this.#disk.revision &&
      content.source === this.#disk.source
    )
      return;
    if (!this.hasUnsavedEdit) {
      this.#import(content);
      return;
    }
    if (content.revision === null) {
      // UTF-8 でなくなったファイルには保存できない 編集は画面に残す
      this.#update({ save: "failed" });
      return;
    }
    // 本文が画面か、編集のもとにした内容と同じなら、失われる変更は無い
    if (content.source === this.source) {
      this.#disk = content;
      this.#external = null;
      this.#update({ save: "saved" });
      return;
    }
    if (content.source === this.#disk.source) {
      this.#disk = content;
      this.#external = null;
      this.#scheduleSave();
      return;
    }
    clearTimeout(this.#saveTimer);
    this.#external = content;
    this.#update({ save: "conflict" });
  }

  #import(content: FileContent): void {
    clearTimeout(this.#saveTimer);
    this.#disk = content;
    this.#external = null;
    this.#update({
      save: content.revision === null ? "read-only" : "saved",
      source: content.source,
      imports: this.#snapshot.imports + 1,
    });
    for (const listener of this.#importListeners) listener(content.source);
  }

  #scheduleSave(): void {
    clearTimeout(this.#saveTimer);
    this.#saveTimer = setTimeout(() => {
      void this.flush();
    }, SAVE_DELAY_MS);
    if (this.#saving === null) this.#update({ save: "unsaved" });
  }

  async #save(): Promise<void> {
    const { revision } = this.#disk;
    if (revision === null) return;
    const { source } = this;
    this.#update({ save: "saving" });
    try {
      const result = await saveContent(this.#id, source, revision);
      if (result.kind === "saved") {
        this.#disk = { source, revision: result.revision };
        this.#markSynced();
        this.#update({ save: this.hasUnsavedEdit ? "unsaved" : "saved" });
        return;
      }
      if (result.kind === "in-use") {
        this.#update({ save: "in-use" });
        return;
      }
      const external = await fetchContent(this.#id);
      this.#markSynced();
      this.#receive(external);
    } catch {
      this.#update({ save: "failed" });
    }
  }

  #markSynced(): void {
    this.#lastRequest += 1;
    this.#lastSync = this.#lastRequest;
  }

  #update(change: Partial<DraftSnapshot>): void {
    const next = { ...this.#snapshot, ...change };
    if (
      next.save === this.#snapshot.save &&
      next.source === this.#snapshot.source &&
      next.imports === this.#snapshot.imports
    )
      return;
    this.#snapshot = next;
    for (const listener of this.#listeners) listener();
  }
}

/**
 * 開いたファイルの編集を、別のファイルに切り替えたあとも持ち続ける
 */
export class Drafts {
  readonly #drafts = new Map<string, Draft>();

  get hasUnsavedEdit(): boolean {
    return [...this.#drafts.values()].some((draft) => draft.hasUnsavedEdit);
  }

  /**
   * ファイルを読み込み、編集中の内容があれば引き継ぐ
   */
  async open(file: FileEntry): Promise<Draft> {
    const opened = this.#drafts.get(file.id);
    if (opened !== undefined) {
      try {
        await opened.reload();
      } catch (error) {
        // 保存していない編集があれば、読み直せなくても画面に残す
        if (!opened.hasUnsavedEdit) throw error;
      }
      return opened;
    }
    const content = await fetchContent(file.id);
    // 待つあいだに、同じファイルの別の読み込みが終わっていることがある
    const draft = this.#drafts.get(file.id) ?? new Draft(file.id, content);
    this.#drafts.set(file.id, draft);
    return draft;
  }

  /**
   * 保存していない編集を保存する 保存できずに残った編集があれば false を返す
   */
  async settle(id: string): Promise<boolean> {
    const draft = this.#drafts.get(id);
    await draft?.flush();
    return draft === undefined || !draft.hasUnsavedEdit;
  }

  /**
   * 名前が変わって無くなったファイルの編集を手放す
   */
  forget(id: string): void {
    this.#drafts.delete(id);
  }

  async flush(): Promise<void> {
    await Promise.all(Array.from(this.#drafts.values(), (draft) => draft.flush()));
  }
}
