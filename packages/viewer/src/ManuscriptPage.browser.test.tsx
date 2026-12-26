import {
  composeManuscript,
  FontPreset,
  NovelCompositionSettings,
  novelComposer,
  parseManuscript,
} from "@sushichan044/kg-core";
import { createRef } from "react";
import { expect, test } from "vite-plus/test";
import { render } from "vitest-browser-react";

import { ManuscriptPage } from "./ManuscriptPage";
import { NovelViewer } from "./NovelViewer";
import type { RenderTypography } from "./typography";

import "./styles.css";

const settings = NovelCompositionSettings.defaults;
const typography: RenderTypography = {
  fontFaces: [],
  fontPreset: settings.appearance.fontPreset,
  fontFamily: FontPreset.of(settings.appearance.fontPreset).family,
  dispose: () => {},
};

function compose() {
  const source = Array.from({ length: 200 }, (_, index) => `　第${index}段落、English 12。`);
  const parsed = parseManuscript(source.join("\n"));
  expect.assert(parsed.ok);
  const composed = composeManuscript(parsed.value, { composer: novelComposer, settings });
  expect.assert(composed.ok);
  expect.assert(composed.value.layout.pages.length > 2);
  return composed.value;
}

// 紙の左上を基準にした、字とノンブルの位置と見た目
function drawing(paper: Element) {
  const origin = paper.getBoundingClientRect();
  return [...paper.querySelectorAll<HTMLElement>(".kgv-glyph, .kgv-folio")].map((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const { color, fontFamily, fontFeatureSettings, fontKerning, fontWeight } =
      getComputedStyle(element);
    return {
      text: element.dataset["text"] ?? element.textContent,
      box: [left - origin.left, top - origin.top, width, height].map((value) => value.toFixed(1)),
      style: { color, fontFamily, fontFeatureSettings, fontKerning, fontWeight },
    };
  });
}

test.for([
  { index: 0, side: "right" },
  { index: 1, side: "left" },
])("draws page $index as the viewer does", async ({ index, side }) => {
  const composed = compose();
  const viewer = await render(<NovelViewer composed={composed} typography={typography} />);
  const inViewer = viewer.container.querySelector(`.kgv-page[data-page-index="${index}"]`);
  expect.assert(inViewer !== null);
  const paper = createRef<HTMLDivElement>();

  await render(
    <div style={{ color: "red", fontWeight: 700 }}>
      <ManuscriptPage composed={composed} typography={typography} index={index} ref={paper} />
    </div>,
  );

  expect.assert(paper.current !== null);
  expect(drawing(paper.current)).toEqual(drawing(inViewer));
  const page = paper.current.querySelector<HTMLElement>(".kgv-page");
  expect(page?.dataset["pageSide"]).toBe(side);
  expect(paper.current.getBoundingClientRect()).toEqual(page?.getBoundingClientRect());
});

test("draws the paper without a shadow or skipped painting", async () => {
  const paper = createRef<HTMLDivElement>();

  await render(
    <ManuscriptPage composed={compose()} typography={typography} index={1} ref={paper} />,
  );

  const page = paper.current?.querySelector(".kgv-page");
  expect.assert(page != null);
  expect(getComputedStyle(page).boxShadow).toBe("none");
  expect(getComputedStyle(page).contentVisibility).toBe("visible");
});

test("draws nothing for a page that does not exist", async () => {
  const paper = createRef<HTMLDivElement>();

  const screen = await render(
    <ManuscriptPage composed={compose()} typography={typography} index={999} ref={paper} />,
  );

  expect(paper.current).toBeNull();
  expect(screen.container.childElementCount).toBe(0);
});

test.for([
  { name: "numbers", props: { startPageNumber: 11 }, numbers: ["11", "12", "13"] },
  { name: "hides the numbers of", props: { showPageNumber: false }, numbers: [] },
])("$name the pages as told", async ({ props, numbers }) => {
  const composed = compose();
  const folios = (container: Element) =>
    [...container.querySelectorAll<HTMLElement>(".kgv-folio")].map(
      ({ dataset }) => dataset["text"],
    );

  const viewer = await render(
    <NovelViewer composed={composed} typography={typography} {...props} />,
  );
  const second = await render(
    <ManuscriptPage composed={composed} typography={typography} index={1} {...props} />,
  );

  expect(folios(viewer.container).slice(0, 3)).toEqual(numbers);
  expect(folios(second.container)).toEqual(numbers.slice(1, 2));
});
