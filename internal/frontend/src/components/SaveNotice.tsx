import { useSyncExternalStore } from "react";

import type { Draft } from "../draft";

/**
 * 保存について、読み手の判断か確認が要るときだけ表示する
 */
export function SaveNotice({ draft }: Readonly<{ draft: Draft }>) {
  const { save } = useSyncExternalStore(draft.subscribe, draft.getSnapshot);
  switch (save) {
    case "conflict": {
      return (
        <div className="preview__notice" role="alert">
          <span>
            ほかのアプリがこのファイルを変更しました。画面の編集はまだ保存していません。どちらを残しますか？
          </span>
          <button
            type="button"
            onClick={() => {
              void draft.keepDraft();
            }}
          >
            画面の編集を残す
          </button>
          <button
            type="button"
            onClick={() => {
              draft.takeExternal();
            }}
          >
            ほかのアプリの変更を残す
          </button>
        </div>
      );
    }
    case "failed":
    case "in-use": {
      return (
        <div className="preview__notice" role="alert">
          <span>
            {save === "in-use"
              ? "ほかのアプリがこのファイルを開いているので、保存できませんでした。そのアプリで閉じてから、もう一度保存してください。編集は画面に残っています。"
              : "ファイルに保存できませんでした。編集は画面に残っています。"}
          </span>
          <button
            type="button"
            onClick={() => {
              void draft.flush();
            }}
          >
            もう一度保存
          </button>
        </div>
      );
    }
    case "read-only": {
      return (
        <div className="preview__notice" role="status">
          <span>
            UTF-8 ではないファイルなので、読むだけです。編集するには、ほかのアプリで UTF-8
            に保存し直してください。
          </span>
        </div>
      );
    }
    case "saved":
    case "unsaved":
    case "saving": {
      return null;
    }
  }
}
