import { useSyncExternalStore } from "react";

import type { Draft, DraftSnapshot } from "../draft";

const LABELS: Readonly<Record<DraftSnapshot["save"], string>> = {
  saved: "保存済み",
  unsaved: "未保存",
  saving: "保存中…",
  failed: "未保存",
  "in-use": "未保存",
  conflict: "未保存",
  "read-only": "読み取り専用",
};

export function SaveStatus({ draft }: Readonly<{ draft: Draft }>) {
  const { save } = useSyncExternalStore(draft.subscribe, draft.getSnapshot);
  return <span className="save-status">{LABELS[save]}</span>;
}
