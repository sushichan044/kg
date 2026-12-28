import type { ManuscriptResults } from "@sushichan044/kg-viewer";
import { startTransition, useState } from "react";
import { expect, test } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { Draft } from "../draft";
import { loadManuscriptPreferences } from "../lib/storage";
import { ManuscriptEditor } from "./ManuscriptEditor";

const RESULTS: ManuscriptResults = {
  subscribe: () => () => {},
  getSnapshot: () => ({ output: null, failure: null, pending: true }),
  fixSource: () => null,
};

// 画面に入る前に React が処理を区切り、タイマーが先に動くくらいの遅さ
function SlowItem() {
  const until = performance.now() + 4.5;
  while (performance.now() < until);
  return null;
}

function NewManuscript() {
  const [draft, setDraft] = useState<Draft | null>(null);
  return draft === null ? (
    <button
      type="button"
      onClick={() => {
        startTransition(() => {
          setDraft(new Draft("new", { source: "", revision: "1" }));
        });
      }}
    >
      作成
    </button>
  ) : (
    <>
      <ManuscriptEditor
        draft={draft}
        results={RESULTS}
        notation={loadManuscriptPreferences().notation}
        editable
        onCaretChange={() => {}}
      />
      <SlowItem />
      <SlowItem />
    </>
  );
}

// タイミングによるので繰り返す
test(
  "focuses a new manuscript even when the screen is slow to render",
  { repeats: 30 },
  async () => {
    const screen = await render(<NewManuscript />);

    // userEvent で押すと画面の更新とそろい、再現しない
    const create = screen.getByRole("button", { name: "作成" }).element();
    expect.assert(create instanceof HTMLElement);
    create.click();

    await expect
      .element(screen.getByRole("textbox", { name: "原稿本文" }), { timeout: 2000 })
      .toHaveFocus();
  },
);
