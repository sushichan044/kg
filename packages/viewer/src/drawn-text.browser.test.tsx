import {
  composeManuscript,
  FontPreset,
  NovelCompositionSettings,
  novelComposer,
  parseManuscript,
} from "@sushichan044/kg-core";
import { logicalRunMeasurer } from "@sushichan044/kg-core/plugin";
import { expect, test } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { NovelViewer } from "./NovelViewer";
import type { ReadyTypography } from "./typography";

import "./styles.css";

test("draws vertical quotes over the authored characters", async () => {
  const parsed = parseManuscript("漢“彼”漢");
  expect.assert(parsed.ok);
  const composed = composeManuscript(parsed.value, {
    composer: novelComposer,
    settings: NovelCompositionSettings.defaults,
  });
  expect.assert(composed.ok);

  const { fontPreset } = composed.value.settings.appearance;
  const typography: ReadyTypography = {
    fontFaces: [],
    fontPreset,
    prepare: (manuscript) => ({ parsed: manuscript, mapRange: (range) => range }),
    fontFamily: FontPreset.of(fontPreset).family,
    composer: novelComposer,
    measurer: logicalRunMeasurer,
    dispose: () => {},
  };

  const screen = await render(<NovelViewer composed={composed.value} typography={typography} />);

  const drawn = [...screen.container.querySelectorAll<HTMLElement>(".kgv-glyph[data-text]")];
  expect(drawn.map((glyph) => getComputedStyle(glyph, "::before").content)).toEqual([
    '"〝"',
    '"〟"',
  ]);
  expect(drawn.map(({ textContent }) => textContent)).toEqual(["“", "”"]);
  for (const glyph of drawn) {
    const source = glyph.querySelector(".kgv-glyph-source");
    expect.assert(source !== null);
    expect(getComputedStyle(source).color).toBe("rgba(0, 0, 0, 0)");
  }
});
