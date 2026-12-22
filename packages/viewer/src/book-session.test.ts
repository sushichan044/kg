import {
  BookSettings,
  composeBook,
  ManuscriptResult,
  parseManuscript,
} from "@sushichan044/kg-core";
import type { BookContent } from "@sushichan044/kg-core";
import { createBookComposer, logicalRunMeasurer } from "@sushichan044/kg-core/plugin";
import { expect, test as base, vi } from "vite-plus/test";

import { BookSession } from "./book-session";
import type { BookSessionInput } from "./book-session";
import type { BookRequest, ProcessedBook } from "./manuscript-pipeline";

const inputOf = (content: BookContent = {}, title = "夜の図書館"): BookSessionInput => ({
  book: {
    title,
    author: "山田",
    parts: [
      { kind: "title-page", back: "blank" },
      { kind: "section", source: "　夜だった。", notation: "kakuyomu" },
    ],
  },
  settings: BookSettings.defaults,
  content,
});

function processed({ outline, settings }: BookRequest): ProcessedBook {
  const manuscript = parseManuscript("　夜だった。");
  expect.assert(manuscript.ok);
  const composed = composeBook(
    {
      title: outline.title,
      author: outline.author,
      parts: [
        { kind: "title-page", back: "blank" },
        { kind: "section", manuscript: manuscript.value },
      ],
    },
    {
      composer: createBookComposer({ measurer: logicalRunMeasurer }),
      settings: BookSettings.defaults,
    },
  );
  expect.assert(composed.ok);
  return {
    outline,
    composition: settings,
    parts: composed.value.parts,
    diagnostics: [],
    proofreadFailure: null,
  };
}

type Fixture = Readonly<{
  requests: BookRequest[];
  session: BookSession;
  notified: ReturnType<typeof vi.fn<() => void>>;
}>;

const test = base.extend<Fixture>({
  requests: async ({}, use) => {
    await use([]);
  },
  notified: async ({}, use) => {
    await use(vi.fn<() => void>());
  },
  session: async ({ requests, notified }, use) => {
    const session = new BookSession({
      loadRenderTypography: () =>
        Promise.resolve(
          ManuscriptResult.succeed({
            fontPreset: "mincho",
            fontFamily: "sans-serif",
            fontFaces: [],
            dispose: () => {},
          }),
        ),
    });
    const disconnect = session.connect({
      process: (request) => {
        requests.push(request);
        return Promise.resolve(ManuscriptResult.succeed(processed(request)));
      },
      dispose: () => {},
    });
    session.subscribe(notified);
    await use(session);
    disconnect();
  },
});

async function outputOf(session: BookSession) {
  await vi.waitFor(() => {
    expect(session.getSnapshot()).toMatchObject({ pending: false, output: expect.anything() });
  });
  const { output } = session.getSnapshot();
  expect.assert(output !== null);
  return output;
}

const folios = ({ composed }: Awaited<ReturnType<typeof outputOf>>) =>
  composed.pages.map(({ folio }) => folio);

test("keeps the same output when new callbacks decide the same text", async ({
  session,
  requests,
  notified,
}) => {
  session.request(inputOf({ folio: ({ page }) => `${page.number}` }));
  const before = await outputOf(session);
  notified.mockClear();

  session.request(inputOf({ folio: ({ page }) => `${page.number}` }));

  expect(session.getSnapshot().output).toBe(before);
  expect(notified).not.toHaveBeenCalled();
  expect(requests).toHaveLength(1);
});

test("changes folios without composing again", async ({ session, requests }) => {
  session.request(inputOf());
  const before = await outputOf(session);

  session.request(inputOf({ folio: ({ page }) => `p.${page.number}` }));

  expect(folios(before)).toEqual([null, null, "3"]);
  expect(folios(await outputOf(session))).toEqual(["p.1", null, "p.3"]);
  expect(requests).toHaveLength(1);
});

test("composes again when the text of an opening changes", async ({ session, requests }) => {
  session.request(inputOf());
  await outputOf(session);

  session.request(inputOf({ opening: ({ part }) => [{ text: `『${part.title}』` }] }));
  await outputOf(session);

  expect(requests.map(({ parts }) => parts[1]?.opening[0]?.text)).toEqual([
    "夜の図書館",
    "『夜の図書館』",
  ]);
});

test.for(["opening", "runningHead", "folio"] as const)(
  "keeps the last book when the %s callback throws, and recovers",
  async (name, { session, notified }) => {
    session.request(inputOf());
    const before = await outputOf(session);
    const failing = () =>
      inputOf({
        [name]: () => {
          throw new Error("boom");
        },
      });

    session.request(failing());
    notified.mockClear();
    session.request(failing());

    expect(session.getSnapshot()).toMatchObject({
      output: before,
      failure: { stage: "book", error: { kind: "ContentThrew", content: name } },
    });
    // 描画のたびに失敗しても、知らせ続けて描画を繰り返させない
    expect(notified).not.toHaveBeenCalled();
    session.request(inputOf());
    expect(session.getSnapshot().failure).toBeNull();
  },
);
