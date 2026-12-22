import {
  ComposeBookError,
  ComposeError,
  composeManuscript,
  kakuyomuParser,
  ManuscriptResult,
  ParseError,
  parseManuscript,
  pixivParser,
  prepareManuscriptForFont,
} from "@sushichan044/kg-core";
import type {
  BookSection,
  BookTitlePage,
  ComposedBookPart,
  FontPresetId,
  ManuscriptDiagnostic,
  NovelComposedManuscript,
  NovelCompositionSettings,
  OpeningLine,
  ParsedManuscript,
} from "@sushichan044/kg-core";
import type { ProofreadError } from "@sushichan044/kg-core/lint";
import { createDefaultProofreadingRules, proofreadManuscript } from "@sushichan044/kg-core/lint";
import {
  createBookComposer,
  createNovelComposer,
  createShapedRunMeasurer,
} from "@sushichan044/kg-core/plugin";
import type { BookComposer, ManuscriptComposer } from "@sushichan044/kg-core/plugin";
import type { BookOutline } from "@sushichan044/kg-core/transfer";

import type { TypographyLoadError } from "./font-files";
import { loadFontShaper } from "./font-shaper";

export type ManuscriptNotation = "kakuyomu" | "pixiv";

export type ManuscriptInput = Readonly<{
  source: string;
  notation: ManuscriptNotation;
  settings: NovelCompositionSettings;
}>;

export type ProcessedManuscript = Readonly<{
  composed: NovelComposedManuscript;
  diagnostics: readonly ManuscriptDiagnostic[];
  proofreadFailure: ProofreadError | null;
}>;

/**
 * 原稿を、まだ解析していない文字列で持つセクション
 */
export type BookSectionInput = Omit<BookSection, "manuscript"> &
  Readonly<{ source: string; notation: ManuscriptNotation }>;

export type BookInput = Readonly<{
  title: string;
  author: string;
  parts: ReadonlyArray<BookTitlePage | BookSectionInput>;
}>;

/**
 * 組版をするスレッドに渡す本 関数は渡せないので、書き出しと扉に置く文字は決めてから渡す
 */
export type BookRequest = Readonly<{
  outline: BookOutline;
  parts: ReadonlyArray<
    (
      | Readonly<{ kind: "title-page" }>
      | Readonly<{ kind: "section"; source: string; notation: ManuscriptNotation }>
    ) &
      Readonly<{ opening: readonly OpeningLine[] }>
  >;
  settings: NovelCompositionSettings;
}>;

/**
 * 本の中の指摘 `part` は `parts` の中での位置を表し、`range` はその原稿の中で数える
 */
export type BookDiagnostic = ManuscriptDiagnostic & Readonly<{ part: number }>;

export type ProcessedBook = Readonly<{
  outline: BookOutline;
  /**
   * 組んだときの設定
   */
  composition: NovelCompositionSettings;
  parts: readonly ComposedBookPart[];
  diagnostics: readonly BookDiagnostic[];
  proofreadFailure: ProofreadError | null;
}>;

export type ManuscriptFailure =
  | Readonly<{ stage: "parse"; error: ParseError }>
  | Readonly<{ stage: "compose"; error: ComposeError }>
  | Readonly<{ stage: "typography"; error: TypographyLoadError }>
  | Readonly<{ stage: "worker"; message: string }>;

export const ManuscriptFailure = {
  describe: (failure: ManuscriptFailure): string => {
    switch (failure.stage) {
      case "parse": {
        return ParseError.describe(failure.error);
      }
      case "compose": {
        return ComposeError.describe(failure.error);
      }
      case "typography": {
        return `書体を読み込めませんでした (${failure.error.kind})`;
      }
      case "worker": {
        return `組版ワーカーが失敗しました: ${failure.message}`;
      }
      default: {
        return failure satisfies never;
      }
    }
  },
} as const;

type BookOnlyFailure = Readonly<{ stage: "book"; error: ComposeBookError }>;

/**
 * 本に特有の失敗を加えたもの
 */
export type BookFailure = ManuscriptFailure | BookOnlyFailure;

export const BookFailure = {
  describe: (failure: BookFailure): string =>
    failure.stage === "book"
      ? ComposeBookError.describe(failure.error)
      : ManuscriptFailure.describe(failure),
} as const;

export type ManuscriptOutcome = ManuscriptResult<ProcessedManuscript, ManuscriptFailure>;

export type BookOutcome = ManuscriptResult<ProcessedBook, BookFailure>;

export type ManuscriptPipeline = Readonly<{
  process: (input: ManuscriptInput) => Promise<ManuscriptOutcome>;
  processBook: (request: BookRequest) => Promise<BookOutcome>;
  dispose: () => void;
}>;

type PresetRuntime = Readonly<{
  // 変わらない段落を使い回せるよう、要求ごとに作り直さない
  composer: ManuscriptComposer<NovelCompositionSettings, NovelComposedManuscript["layout"]>;
  bookComposer: BookComposer;
  dispose: () => void;
}>;

async function loadPresetRuntime(
  fontPreset: FontPresetId,
): Promise<ManuscriptResult<PresetRuntime, TypographyLoadError>> {
  const loaded = await loadFontShaper(fontPreset);
  if (!loaded.ok) return loaded;
  const { shaper } = loaded.value;
  const measurer = createShapedRunMeasurer(shaper);
  return ManuscriptResult.succeed({
    composer: createNovelComposer({ measurer }),
    bookComposer: createBookComposer({ measurer }),
    dispose: shaper.dispose,
  });
}

type SectionSource = Readonly<{
  source: string;
  notation: ManuscriptNotation;
  fontPreset: FontPresetId;
}>;

type SectionReport = Pick<ProcessedManuscript, "diagnostics" | "proofreadFailure">;

/**
 * Parse、prepare、compose、proofread を順に行う
 * DOM を使わないので、Worker でもメインスレッドでも同じものが動く
 */
export function createManuscriptPipeline(): ManuscriptPipeline {
  // 失敗した読み込みは残さず、次の要求で読み直す
  const runtimes = new Map<
    FontPresetId,
    Promise<ManuscriptResult<PresetRuntime, TypographyLoadError>>
  >();
  // ルールは関数を含み structured clone できないので、要求では受け取らずここで作る
  const rules = createDefaultProofreadingRules();

  const runtimeFor = (fontPreset: FontPresetId) => {
    const found = runtimes.get(fontPreset);
    if (found !== undefined) return found;
    const loading = loadPresetRuntime(fontPreset).then((result) => {
      if (!result.ok) runtimes.delete(fontPreset);
      return result;
    });
    runtimes.set(fontPreset, loading);
    return loading;
  };

  /**
   * `compose` には組み方だけを任せ、その前後の処理は 1 つの原稿でも本のセクションでも同じにする
   */
  const processSection = <
    TComposed extends Readonly<{ composed: NovelComposedManuscript }>,
    TFailure,
  >(
    { source, notation, fontPreset }: SectionSource,
    compose: (manuscript: ParsedManuscript) => ManuscriptResult<TComposed, TFailure>,
  ): ManuscriptResult<TComposed & SectionReport, ManuscriptFailure | TFailure> => {
    const parsed = parseManuscript(source, {
      parser: notation === "pixiv" ? pixivParser : kakuyomuParser,
    });
    if (!parsed.ok) return ManuscriptResult.fail({ stage: "parse", error: parsed.error });

    const prepared = prepareManuscriptForFont(parsed.value, fontPreset);
    const composed = compose(prepared.parsed);
    if (!composed.ok) return composed;

    const proofread = proofreadManuscript(composed.value.composed, { rules });
    return ManuscriptResult.succeed({
      ...composed.value,
      diagnostics: [
        ...parsed.warnings.map((warning) =>
          Object.assign({}, warning, { range: prepared.mapRange(warning.range) }),
        ),
        ...composed.warnings,
        ...(proofread.ok ? [...proofread.warnings, ...proofread.value] : []),
      ],
      proofreadFailure: proofread.ok ? null : proofread.error,
    });
  };

  return {
    process: async ({ source, notation, settings }) => {
      const fontPreset = settings.appearance.fontPreset;
      const runtime = await runtimeFor(fontPreset);
      if (!runtime.ok) return ManuscriptResult.fail({ stage: "typography", error: runtime.error });

      const { composer } = runtime.value;
      return processSection({ source, notation, fontPreset }, (manuscript) => {
        const composed = composeManuscript(manuscript, { composer, settings });
        return composed.ok
          ? ManuscriptResult.succeed({ composed: composed.value }, composed.warnings)
          : ManuscriptResult.fail({ stage: "compose", error: composed.error });
      });
    },
    processBook: async ({ outline, parts: requested, settings }) => {
      const fontPreset = settings.appearance.fontPreset;
      const runtime = await runtimeFor(fontPreset);
      if (!runtime.ok) return ManuscriptResult.fail({ stage: "typography", error: runtime.error });

      const { bookComposer } = runtime.value;
      const parts: ComposedBookPart[] = [];
      const diagnostics: BookDiagnostic[] = [];
      let proofreadFailure: ProofreadError | null = null;
      for (const [index, part] of requested.entries()) {
        const options = { opening: part.opening, settings };
        if (part.kind === "title-page") {
          const composed = bookComposer.composeTitlePage(index, options);
          if (!composed.ok) return ManuscriptResult.fail({ stage: "book", error: composed.error });
          parts.push(composed.value);
          continue;
        }
        const { source, notation } = part;
        const section = processSection({ source, notation, fontPreset }, (manuscript) => {
          const composed = bookComposer.composeSection(index, manuscript, options);
          return composed.ok
            ? composed
            : ManuscriptResult.fail<BookFailure>({ stage: "book", error: composed.error });
        });
        if (!section.ok) return section;
        const { kind, composed, opening } = section.value;
        parts.push({ kind, composed, opening });
        // 別々の原稿の指摘が同じ id になりうるので、部分の位置を付ける
        for (const diagnostic of section.value.diagnostics)
          diagnostics.push({ ...diagnostic, id: `${index}:${diagnostic.id}`, part: index });
        proofreadFailure ??= section.value.proofreadFailure;
      }
      return ManuscriptResult.succeed({
        outline,
        composition: settings,
        parts,
        diagnostics,
        proofreadFailure,
      });
    },
    dispose: () => {
      for (const loading of runtimes.values())
        void loading.then((result) => {
          if (result.ok) result.value.dispose();
        });
      runtimes.clear();
    },
  };
}
