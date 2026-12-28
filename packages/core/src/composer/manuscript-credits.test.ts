import { expect, test } from "vite-plus/test";

import { parseManuscript } from "../parser/parse-manuscript";
import { composeManuscript } from "./compose-manuscript";
import { NovelCompositionSettings } from "./composition-settings";
import { ManuscriptCredits } from "./manuscript-credits";
import { novelComposer } from "./novel-composer";

const settings = NovelCompositionSettings.defaults;

function compose(composition: NovelCompositionSettings) {
  const parsed = parseManuscript("本文です。");
  expect.assert(parsed.ok);
  const composed = composeManuscript(parsed.value, {
    composer: novelComposer,
    settings: composition,
  });
  expect.assert(composed.ok);
  return composed.value.layout;
}

test("leaves the settings alone without a title and an author", () => {
  const placed = ManuscriptCredits.place(settings, { title: " ", author: "" });

  expect(placed).toBe(settings);
});

test.for([
  { credits: { title: "題名", author: "著者" }, texts: ["題名", "著者"], leading: 4 },
  { credits: { title: "題名", author: "" }, texts: ["題名"], leading: 2 },
  { credits: { title: "", author: " 著者 " }, texts: ["著者"], leading: 2 },
])("keeps $leading lines for $texts", ({ credits, texts, leading }) => {
  const placed = ManuscriptCredits.place(settings, credits);

  expect(placed.frames?.map(({ text }) => text)).toEqual(texts);
  expect(placed.offsets.document.leading).toBe(leading);
});

test("adds to the blank lines and the frames that are already there", () => {
  const own = {
    page: "first",
    text: "枠",
    rightMm: 0,
    topMm: 0,
    widthMm: 10,
    heightMm: 10,
    fontSizeQ: 16,
    linePitchQ: 24,
  } as const;
  const base: NovelCompositionSettings = {
    ...settings,
    offsets: {
      document: { leading: 1, trailing: 3 },
      page: { leading: 1, trailing: 0 },
      stage: { leading: 1, trailing: 0 },
    },
    frames: [own],
  };
  const pitchMm = settings.appearance.fontSizeQ / 4 + settings.page.lineGapMm;

  const placed = ManuscriptCredits.place(base, { title: "", author: "著者" });

  expect(placed.offsets.document).toEqual({ leading: 3, trailing: 3 });
  expect(placed.frames).toMatchObject([own, { text: "著者" }]);
  expect(placed.frames?.[1]?.rightMm).toBeCloseTo(pitchMm * 2);
});

test("reports a title that does not fit on its two lines", () => {
  const long = compose(ManuscriptCredits.place(settings, { title: "長".repeat(80), author: "" }));
  const folded = compose(ManuscriptCredits.place(settings, { title: "長".repeat(30), author: "" }));

  expect(long.frames[0]?.overflows).toBe(true);
  expect(folded.frames[0]?.lines).toHaveLength(2);
  expect(folded.frames[0]?.overflows).toBe(false);
});
