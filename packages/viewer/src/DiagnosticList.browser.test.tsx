import { parseManuscript } from "@sushichan044/kg-core";
import { proofreadManuscript, recommended } from "@sushichan044/kg-core/lint";
import { expect, test, vi } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { DiagnosticList } from "./DiagnosticList";

function diagnostics() {
  const parsed = parseManuscript("問題");
  expect.assert(parsed.ok, "fixture setup failed");

  const result = proofreadManuscript(parsed.value, recommended);
  expect.assert(result.ok, "fixture did not proofread");

  return result.value;
}

test("renders controlled diagnostics and reports selection", async () => {
  const items = diagnostics();
  const firstItem = items[0];
  expect.assert(firstItem !== undefined, "fixture produced no diagnostics");
  let selected = "";

  const screen = await render(
    <DiagnosticList
      diagnostics={items}
      activeDiagnosticId={firstItem.id}
      onSelect={(item) => {
        selected = item.id;
      }}
    />,
  );
  const button = screen.getByRole("button", { name: /行.*列の本文へ移動/ }).first();
  await expect.element(button).toHaveAttribute("aria-current", "true");

  await button.click();

  expect(selected).toBe(firstItem.id);
});

test("renders diagnostic text outside the navigation button for native selection", async () => {
  const items = diagnostics();
  const first = items[0];
  expect.assert(first !== undefined);
  const screen = await render(<DiagnosticList diagnostics={items} onSelect={() => {}} />);
  const description = screen.container.querySelector(".kgv-diagnostic-description");
  expect.assert(description !== null);
  expect.assert(screen.container.querySelector("button.kgv-diagnostic-jump") !== null);
  const selection = window.getSelection();
  expect.assert(selection !== null);
  const range = document.createRange();
  range.selectNodeContents(description);

  selection.removeAllRanges();
  selection.addRange(range);

  expect(selection.toString()).toBe(first.message);
  expect(description.closest("button")).toBeNull();
  selection.removeAllRanges();
});

test("offers the fix of a diagnostic that has one", async () => {
  const [item] = diagnostics();
  expect.assert(item?.suggestion !== undefined);
  const { suggestion: _suggestion, ...unfixable } = item;
  const fixed: string[] = [];

  const screen = await render(
    <DiagnosticList
      diagnostics={[item, { ...unfixable, id: "unfixable" }]}
      onFix={({ id }) => fixed.push(id)}
    />,
  );
  await screen.getByRole("button", { name: "全角スペースを入れる" }).click();

  expect(fixed).toEqual([item.id]);
});

test("moves from anywhere in an item, except its fix button and while text is selected", async () => {
  const [item] = diagnostics();
  expect.assert(item?.suggestion !== undefined);
  const selected: string[] = [];
  const screen = await render(
    <DiagnosticList
      diagnostics={[item]}
      onSelect={({ id }) => selected.push(id)}
      onFix={() => {}}
    />,
  );
  const message = screen.getByText(item.message);

  await message.click();
  await screen.getByRole("button", { name: "全角スペースを入れる" }).click();

  expect(selected).toEqual([item.id]);

  window.getSelection()?.selectAllChildren(message.element());
  message.element().dispatchEvent(new MouseEvent("click", { bubbles: true }));

  expect(selected).toEqual([item.id]);
  window.getSelection()?.removeAllRanges();
});

test("offers to fix everything only while something is safe to fix", async () => {
  const items = diagnostics();
  const onFixAll = vi.fn<() => void>();
  const suggestionsOnly = items.filter(({ fix }) => fix === undefined);
  const parsed = parseManuscript("　そう...ですか");
  expect.assert(parsed.ok);
  const fixable = proofreadManuscript(parsed.value, recommended);
  expect.assert(fixable.ok);

  const screen = await render(<DiagnosticList diagnostics={suggestionsOnly} onFixAll={onFixAll} />);
  await expect.element(screen.getByRole("button")).not.toBeInTheDocument();
  await screen.rerender(<DiagnosticList diagnostics={fixable.value} onFixAll={onFixAll} />);
  await screen.getByRole("button", { name: "1件をまとめて直す" }).click();

  expect(onFixAll).toHaveBeenCalledOnce();
});
