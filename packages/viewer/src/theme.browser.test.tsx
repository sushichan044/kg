import {
  NovelCompositionSettings,
  composeManuscript,
  novelComposer,
  parseManuscript,
} from "@sushichan044/kg-core";
import { createDefaultProofreadingRules, proofreadManuscript } from "@sushichan044/kg-core/lint";
import { expect, test } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { DiagnosticList } from "./DiagnosticList";
import { NovelViewer } from "./NovelViewer";

import "./styles.css";

type RenderOptions = Readonly<{ hostStyles?: string; tokens?: Record<`--kgv-${string}`, string> }>;

async function renderInHost({ hostStyles = "", tokens = {} }: RenderOptions) {
  const parsed = parseManuscript("数字は2026年のまま。");
  expect.assert(parsed.ok, "fixture did not parse");
  const composed = composeManuscript(parsed.value, {
    composer: novelComposer,
    settings: NovelCompositionSettings.defaults,
  });
  expect.assert(composed.ok, "fixture did not compose");
  const proofread = proofreadManuscript(composed.value, {
    rules: createDefaultProofreadingRules(),
  });
  expect.assert(proofread.ok, "fixture did not proofread");
  const first = proofread.value[0];
  expect.assert(first !== undefined, "fixture produced no diagnostics");

  const screen = await render(
    <div style={tokens}>
      <style>{hostStyles}</style>
      <NovelViewer
        composed={composed.value}
        diagnostics={proofread.value}
        activeDiagnosticId={first.id}
      />
      <DiagnosticList
        diagnostics={proofread.value}
        activeDiagnosticId={first.id}
        onSelect={() => {}}
      />
    </div>,
  );
  await expect
    .poll(() => screen.container.querySelector(".kgv-viewer") !== null, { timeout: 10000 })
    .toBe(true);

  return {
    styleOf: (selector: string) => {
      const element = screen.container.querySelector<HTMLElement>(selector);
      expect.assert(element !== null, `missing ${selector}`);
      return getComputedStyle(element);
    },
  };
}

test("applies tokens set on an ancestor to the viewer and the diagnostic list", async () => {
  const { styleOf } = await renderInHost({
    tokens: {
      "--kgv-surface": "rgb(1, 1, 1)",
      "--kgv-padding": "7px",
      "--kgv-page-gap": "9px",
      "--kgv-paper": "rgb(2, 2, 2)",
      "--kgv-text": "rgb(3, 3, 3)",
      "--kgv-page-shadow": "none",
      "--kgv-grid": "rgb(4, 4, 4)",
      "--kgv-grid-width": "2px",
      "--kgv-panel": "rgb(5, 5, 5)",
      "--kgv-panel-text": "rgb(6, 6, 6)",
      "--kgv-focus": "rgb(7, 7, 7)",
    },
  });

  expect(styleOf(".kgv-viewer").backgroundColor).toBe("rgb(1, 1, 1)");
  expect(styleOf(".kgv-viewport").paddingTop).toBe("7px");
  expect(styleOf(".kgv-stack").rowGap).toBe("9px");
  expect(styleOf(".kgv-page").backgroundColor).toBe("rgb(2, 2, 2)");
  expect(styleOf(".kgv-glyph").color).toBe("rgb(3, 3, 3)");
  expect(styleOf(".kgv-page").boxShadow).toBe("none");
  expect(styleOf(".kgv-rule-cell").borderTopColor).toBe("rgb(4, 4, 4)");
  expect(styleOf(".kgv-rule-cell").borderTopWidth).toBe("2px");
  expect(styleOf(".kgv-diagnostic-jump").backgroundColor).toBe("rgb(5, 5, 5)");
  expect(styleOf(".kgv-diagnostic-jump").color).toBe("rgb(6, 6, 6)");
  expect(styleOf('.kgv-diagnostic-jump[aria-current="true"]').borderTopColor).toBe("rgb(7, 7, 7)");
});

test("lets a single class selector override any default style", async () => {
  const { styleOf } = await renderInHost({
    hostStyles: `
      .kgv-rule-cell { border: 3px solid rgb(1, 1, 1); }
      .kgv-cell { background: rgb(2, 2, 2); outline: none; }
      .kgv-diagnostic-item { padding: 5px; }
      .kgv-diagnostic-location { margin: 6px; }
      .kgv-diagnostic-jump { border: 0; outline: none; }
    `,
  });

  expect(styleOf(".kgv-rule-cell:last-child").borderBottomWidth).toBe("3px");
  expect(styleOf(".kgv-cell[data-diagnostic-active]").backgroundColor).toBe("rgb(2, 2, 2)");
  expect(styleOf(".kgv-cell[data-diagnostic-active]").outlineStyle).toBe("none");
  expect(styleOf(".kgv-diagnostic-item").paddingTop).toBe("5px");
  expect(styleOf(".kgv-diagnostic-location").marginTop).toBe("6px");
  expect(styleOf('.kgv-diagnostic-jump[aria-current="true"]').borderTopWidth).toBe("0px");
});

test("colours diagnostics by severity through the diagnostic token", async () => {
  const { styleOf } = await renderInHost({
    hostStyles: `
      .kgv-cell[data-diagnostic-severity="error"] { --kgv-diagnostic: rgb(0, 0, 255); }
    `,
  });

  const expected = document.createElement("span");
  expected.style.background = "color-mix(in srgb, rgb(0, 0, 255) 24%, transparent)";
  document.body.append(expected);
  const { backgroundColor } = getComputedStyle(expected);
  expected.remove();

  expect(styleOf(".kgv-cell[data-diagnostic-active]").backgroundColor).toBe(backgroundColor);
});
