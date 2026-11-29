import { forEachDiagnostic, forceLinting, nextDiagnostic } from "@codemirror/lint";
import { EditorView } from "@codemirror/view";
import { ManuscriptDiagnostic, ManuscriptRange } from "@sushichan044/kg-core";
import { NamespacedId } from "@sushichan044/kg-core/plugin";
import { expect, test as base, vi } from "vite-plus/test";

import { manuscriptLinter } from "./codemirror";

function diagnosticAt(source: string, start: number) {
  const bounds = { start, end: start + 1 };
  return ManuscriptDiagnostic.of({
    source,
    origin: { kind: "rule", id: NamespacedId.of("test/example") },
    severity: "error",
    code: "example",
    message: "Check this character",
    range: ManuscriptRange.of({ source: bounds, display: bounds, graphemes: bounds }),
  });
}

type Analyze = (source: string) => Promise<readonly ManuscriptDiagnostic[]>;

const test = base.extend<{
  editor: {
    view: EditorView;
    analyze: ReturnType<typeof vi.fn<Analyze>>;
  };
}>({
  editor: async ({}, use) => {
    const analyze = vi.fn<Analyze>();
    const view = new EditorView({
      doc: "abc",
      extensions: manuscriptLinter(analyze, { delay: 60_000 }),
    });
    try {
      await use({ view, analyze });
    } finally {
      view.destroy();
    }
  },
});

function diagnosticStarts(view: EditorView) {
  const positions: number[] = [];
  forEachDiagnostic(view.state, (_diagnostic, from) => positions.push(from));
  return positions;
}

test("keeps marks and F8 mapped while discarding lint results for an older document", async ({
  editor: { view, analyze },
}) => {
  analyze.mockResolvedValueOnce([diagnosticAt("abc", 2)]);
  forceLinting(view);
  await vi.waitFor(() => {
    expect(diagnosticStarts(view)).toEqual([2]);
  });

  let resolveOlder: (diagnostics: readonly ManuscriptDiagnostic[]) => void = () => {
    throw new Error("Lint request has not started");
  };
  const olderResult = new Promise<readonly ManuscriptDiagnostic[]>((resolve) => {
    resolveOlder = resolve;
  });
  analyze.mockReturnValueOnce(olderResult);
  view.dispatch({ changes: { from: 0, insert: "X" } });
  forceLinting(view);

  view.dispatch({ changes: { from: 0, insert: "Y" } });
  resolveOlder([diagnosticAt("Xabc", 1)]);
  await olderResult;
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });

  expect(diagnosticStarts(view)).toEqual([4]);
  expect(nextDiagnostic(view)).toBe(true);
  expect(view.state.selection.main.from).toBe(4);

  analyze.mockResolvedValueOnce([diagnosticAt("YXabc", 2)]);
  forceLinting(view);

  await vi.waitFor(() => {
    expect(diagnosticStarts(view)).toEqual([2]);
  });
  expect(analyze.mock.calls).toEqual([["abc"], ["Xabc"], ["YXabc"]]);
});
