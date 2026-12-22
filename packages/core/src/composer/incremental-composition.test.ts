import * as v from "valibot";
import { describe, expect, test as base } from "vite-plus/test";

import { kakuyomuParser } from "../parser/kakuyomu-parser";
import { parseManuscript } from "../parser/parse-manuscript";
import { ManuscriptRange } from "../range/manuscript-range";
import { composeManuscript } from "./compose-manuscript";
import { NovelCompositionSettings } from "./composition-settings";
import { createManuscriptReceiver, createManuscriptSender } from "./manuscript-transfer";
import { createNovelComposer } from "./novel-composer";
import type { NovelComposedManuscript } from "./novel-composer";
import type { RunMeasurer } from "./run-measurer";
import { logicalRunMeasurer } from "./run-measurer";

const SETTINGS = NovelCompositionSettings.defaults;

const PARAGRAPHS = [
  "　静かな机に、|原稿《げんこう》用紙を広げた。それから窓の外を眺めて、《《何か》》を思い出そうとした。",
  "「本当にそれでいいの？　後悔しない？」",
  "",
  "　Tokyo Stationで12時に待つ。か\u3099と葛󠄀も👨‍👩‍👧も字である。",
  "　ああ！？　そうだった+　次へ。",
];

type Compose = (source: string, settings?: NovelCompositionSettings) => NovelComposedManuscript;

function composerOf(measurer: RunMeasurer = logicalRunMeasurer): Compose {
  const composer = createNovelComposer({ measurer });
  return (source, settings = SETTINGS) => {
    const parsed = parseManuscript(source, { parser: kakuyomuParser });
    expect.assert(parsed.ok, "fixture did not parse");
    const composed = composeManuscript(parsed.value, { composer, settings });
    expect.assert(composed.ok, "fixture did not compose");
    return composed.value;
  };
}

const test = base.extend<{ compose: Compose }>({
  compose: async ({}, use) => {
    await use(composerOf());
  },
});

function replaced(index: number, ...paragraphs: string[]): string {
  return PARAGRAPHS.toSpliced(index, 1, ...paragraphs).join("\n");
}

function drawnTexts({ layout }: NovelComposedManuscript): string[] {
  return layout.pages
    .flatMap(({ stages }) => stages)
    .flatMap(({ lines }) => lines)
    .flatMap(({ items }) => items)
    .flatMap((item) => ("drawnText" in item && item.drawnText ? [item.drawnText] : []));
}

const EDITS = [
  { name: "a changed first paragraph", source: replaced(0, "　書き直した。") },
  { name: "an inserted paragraph", source: replaced(2, "　追記。", "") },
  { name: "a removed paragraph", source: replaced(1) },
  { name: "repeated paragraphs", source: [...PARAGRAPHS, ...PARAGRAPHS].join("\n") },
  { name: "CRLF line breaks", source: PARAGRAPHS.join("\r\n") },
  { name: "an emptied manuscript", source: "" },
];

const A4_SETTINGS = NovelCompositionSettings.forPaper("a4", SETTINGS);

const LINE_SETTING_CHANGES = [
  {
    name: "the line length",
    settings: NovelCompositionSettings.forPaper("a4", {
      ...SETTINGS,
      flow: { ...SETTINGS.flow, lineLengthEm: 20 },
    }),
  },
  {
    name: "the font size",
    settings: NovelCompositionSettings.forPaper("a4", {
      ...SETTINGS,
      appearance: { ...SETTINGS.appearance, fontSizeQ: 12 },
    }),
  },
  {
    name: "the typeface",
    settings: NovelCompositionSettings.forPaper("a4", {
      ...SETTINGS,
      appearance: { ...SETTINGS.appearance, fontPreset: "genei-koburi" },
    }),
  },
  {
    name: "the sentence-ending mark list",
    settings: { ...A4_SETTINGS, additionalSentenceEndingMarks: "+" },
  },
];

// 書体と文字サイズによって欧文の幅が変わる測定器
const fontDependentMeasurer: RunMeasurer = (request) => ({
  kind: "advance",
  advanceEm:
    logicalRunMeasurer(request).advanceEm *
    (request.presentation === "sideways"
      ? request.fontSizeQ / 10 + (request.fontPreset === "mincho" ? 0 : 0.5)
      : 1),
});

describe("incremental composition", () => {
  test.for(EDITS)("composes $name like a fresh composer", ({ source }, { compose }) => {
    compose(PARAGRAPHS.join("\n"));

    const incremental = compose(source);

    expect(incremental).toEqual(composerOf()(source));
  });

  test("measures only the paragraph that changed", () => {
    const requests: string[] = [];
    const compose = composerOf((request) => {
      requests.push(request.text);
      return logicalRunMeasurer(request);
    });
    compose(PARAGRAPHS.join("\n"));
    requests.length = 0;

    compose(replaced(1, "麒麟"));

    expect(new Set(requests)).toEqual(new Set(["麒", "麟"]));
  });

  test("keeps the pages before an edit", ({ compose }) => {
    const long = Array.from({ length: 60 }, (_, index) => `　${index}番目の段落。`);
    const before = compose(long.join("\n"));

    const after = compose([...long, "　追記。"].join("\n"));

    expect(before.layout.pages.length).toBeGreaterThan(1);
    expect(after.layout.pages[0]).toBe(before.layout.pages[0]);
  });

  test.for(LINE_SETTING_CHANGES)("composes again when $name changes", ({ settings }) => {
    const source = PARAGRAPHS.join("\n");
    const compose = composerOf(fontDependentMeasurer);
    const before = compose(source, A4_SETTINGS);

    const incremental = compose(source, settings);

    expect(incremental.layout).not.toEqual(before.layout);
    expect(incremental).toEqual(composerOf(fontDependentMeasurer)(source, settings));
  });

  test("composes alternating manuscripts like fresh composers", ({ compose }) => {
    const first = PARAGRAPHS.join("\n");
    const second = PARAGRAPHS.toReversed().join("\n");

    const alternated = [first, second, first].map((source) => compose(source));

    expect(alternated).toEqual([first, second, first].map((source) => composerOf()(source)));
  });

  test("keeps an annotation that spans paragraphs", () => {
    const parsed = parseManuscript("追記\n前半\n後半");
    expect.assert(parsed.ok);
    const { graphemes } = parsed.value;
    const range = ManuscriptRange.merge(graphemes.slice(4, 7).map((member) => member.range));
    expect.assert(range !== null);
    const manuscript = { ...parsed.value, annotations: [{ kind: "bold" as const, range }] };

    const result = composeManuscript(manuscript, {
      composer: createNovelComposer({ measurer: logicalRunMeasurer }),
      settings: SETTINGS,
    });

    expect.assert(result.ok);
    const annotations = result.value.layout.pages
      .flatMap(({ stages }) => stages.flatMap(({ lines }) => lines))
      .flatMap((line) => line.annotations);
    expect(annotations).toMatchObject([
      { continuation: "start", annotationRange: range, fragmentRange: graphemes[4]?.range },
      { continuation: "end", annotationRange: range, fragmentRange: graphemes[6]?.range },
    ]);
  });

  test("assembles a layout that satisfies the published schema", ({ compose }) => {
    const { layoutSchema } = createNovelComposer({ measurer: logicalRunMeasurer });
    const { layout } = compose(PARAGRAPHS.join("\n"));

    // 複製した値は信頼されず、スキーマの全体で検証される
    const result = v.safeParse(layoutSchema, globalThis.structuredClone(layout));

    expect(result.success).toBe(true);
  });

  test("still rejects a layout that was altered after composition", ({ compose }) => {
    const { layoutSchema } = createNovelComposer({ measurer: logicalRunMeasurer });
    const { layout } = compose(PARAGRAPHS.join("\n"));

    const result = v.safeParse(layoutSchema, { ...layout, stats: { ...layout.stats, pages: -1 } });

    expect(result.success).toBe(false);
  });
});

describe("manuscript transfer", () => {
  test("rebuilds the composed manuscript on the receiving side", ({ compose }) => {
    const composed = compose(PARAGRAPHS.join("\n"));

    const message = globalThis.structuredClone(createManuscriptSender().send(composed, null));
    const received = createManuscriptReceiver().receive(message);

    expect(received).toEqual(composed);
  });

  test("keeps a glyph that is drawn differently from the manuscript", ({ compose }) => {
    const composed = compose("　彼は“例の件”と言った。");

    const received = createManuscriptReceiver().receive(
      globalThis.structuredClone(createManuscriptSender().send(composed, null)),
    );

    expect(drawnTexts(received)).toEqual(["〝", "〟"]);
    expect(received.layout).toEqual(composed.layout);
  });

  test("keeps hyphenated line ends through edits", ({ compose }) => {
    const sender = createManuscriptSender();
    const receiver = createManuscriptReceiver();
    // 単語の途中で行末になり、詰められるアキが無いので、ハイフンで分けるほかない
    const divided = `${"漢".repeat(SETTINGS.flow.lineLengthEm - 5)}international漢漢`;
    const sources = [
      `　前の段落。\n${divided}`,
      `　前の段落を、長く書き直した。\n　段落も増やした。\n${divided}`,
      `　前の段落を、長く書き直した。\n　段落も増やした。\n${divided}漢`,
    ];

    const received = sources.map((source) =>
      receiver.receive(globalThis.structuredClone(sender.send(compose(source), receiver.known()))),
    );

    const fresh = sources.map((source) => composerOf()(source));
    expect(received).toEqual(fresh);
    for (const composed of received)
      expect(drawnTexts(composed)).toContainEqual(expect.stringMatching(/[a-z]-$/u));
  });

  test("sends only the paragraphs that changed", ({ compose }) => {
    const sender = createManuscriptSender();
    const receiver = createManuscriptReceiver();
    receiver.receive(globalThis.structuredClone(sender.send(compose(PARAGRAPHS.join("\n")), null)));
    const edited = compose(replaced(1, "　追記。", "　もう一つ。"));

    const message = sender.send(edited, receiver.known());

    expect.assert(message.kind === "paragraphs");
    expect(message.fresh).toHaveLength(2);
    expect(receiver.receive(globalThis.structuredClone(message))).toEqual(edited);
  });

  test("sends everything to a receiver that missed the last message", ({ compose }) => {
    const sender = createManuscriptSender();
    const receiver = createManuscriptReceiver();
    receiver.receive(globalThis.structuredClone(sender.send(compose("一"), null)));
    sender.send(compose("一\n二"), receiver.known());
    const latest = compose("一\n二\n三");

    const received = receiver.receive(
      globalThis.structuredClone(sender.send(latest, receiver.known())),
    );

    expect(received).toEqual(latest);
  });

  test("passes a manuscript that another composer made as it is", ({ compose }) => {
    const composed = compose("一");
    const altered = { ...composed, layout: { ...composed.layout } };

    const message = createManuscriptSender().send(altered, null);

    expect(createManuscriptReceiver().receive(message)).toEqual(altered);
  });
});
