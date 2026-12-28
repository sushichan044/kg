import { ManuscriptCredits, NovelCompositionSettings } from "@sushichan044/kg-core";
import { restoreRules } from "@sushichan044/kg-core/lint";
import { ExportSettings } from "@sushichan044/kg-viewer/export-dialog";
import * as v from "valibot";

const APP_STATE_KEY = "kg.app.state.v1";
const PREFERENCES_KEY = "kg.manuscript.preferences.v7";
const PAGE_KEY_PREFIX = "kg.app.page.v1:";
const CREDITS_KEY_PREFIX = "kg.manuscript.credits.v1:";

const readonlyObject = <const TEntries extends v.ObjectEntries>(entries: TEntries) =>
  v.pipe(v.strictObject(entries), v.readonly());
const AppStateSchema = readonlyObject({
  version: v.literal(1),
  selectedPath: v.nullable(v.string()),
});

const RulesSchema = v.pipe(v.unknown(), v.transform(restoreRules));

export const StartPageNumberSchema = v.pipe(
  v.number(),
  v.integer(),
  v.minValue(1),
  v.maxValue(9999),
);

const marginLength = () => v.pipe(v.number(), v.finite(), v.minValue(0));
// 仕上がりの端から測った余白と、行送りと段間 null の間は余白の内側を満たすように決める
const SpacingSchema = readonlyObject({
  topMm: marginLength(),
  bottomMm: marginLength(),
  innerMm: marginLength(),
  outerMm: marginLength(),
  linePitchQ: v.nullable(marginLength()),
  stageGapMm: v.nullable(marginLength()),
});

const ManuscriptPreferencesSchema = v.pipe(
  v.object({
    version: v.literal(7),
    notation: v.union([v.literal("pixiv"), v.literal("kakuyomu")]),
    composition: NovelCompositionSettings.schema,
    // 指定しているあいだは、composition の余白、行送り、段間をここから決める
    spacing: v.optional(v.nullable(SpacingSchema), null),
    showGrid: v.boolean(),
    editor: v.optional(v.boolean(), true),
    spread: v.optional(v.boolean(), false),
    startPageSide: v.optional(v.picklist(["left", "right"]), "right"),
    showPageNumber: v.optional(v.boolean(), true),
    startPageNumber: v.optional(StartPageNumberSchema, 1),
    exportFormat: v.optional(
      v.picklist(ExportSettings.formats),
      () => ExportSettings.defaults.format,
    ),
    // 書き出すときに仕上がりの外に足す幅 印刷所が求めるときだけ付ける
    bleedMm: v.optional(v.picklist(ExportSettings.bleeds), () => ExportSettings.defaults.bleedMm),
    // 勧める設定から変えたルールだけを持つ
    rules: v.optional(RulesSchema, {}),
    zoom: v.pipe(v.number(), v.finite(), v.minValue(1)),
    fit: v.boolean(),
  }),
  v.readonly(),
);

const CreditsSchema = readonlyObject({ title: v.string(), author: v.string() });

const PageSchema = v.pipe(v.number(), v.integer(), v.minValue(0));
const PreviousA5Schema = v.looseObject({
  // 余白を指定できる版が保存した設定は、同じ値でも利用者が選んだもの
  spacing: v.optional(v.undefined()),
  composition: v.looseObject({
    appearance: v.looseObject({ paperSize: v.literal("a5") }),
    page: v.looseObject({ topMm: v.literal(12), bottomMm: v.literal(16.55) }),
  }),
});
// 廃止したゴシックの書体を選んでいた設定
const RetiredFontPresetSchema = v.looseObject({
  composition: v.looseObject({
    appearance: v.looseObject({ fontPreset: v.literal("gothic") }),
  }),
});

type AppState = v.InferOutput<typeof AppStateSchema>;
export type ManuscriptPreferences = v.InferOutput<typeof ManuscriptPreferencesSchema>;
/**
 * 組版の設定と、それを決める余白の指定 互いに関係するので、まとめて置き換える
 */
export type PageLayout = Pick<ManuscriptPreferences, "composition" | "spacing">;
export type ManuscriptNotation = ManuscriptPreferences["notation"];

/**
 * @internal
 */
export const DEFAULT_APP_STATE: AppState = { version: 1, selectedPath: null };
/**
 * @internal
 */
export const DEFAULT_MANUSCRIPT_PREFERENCES: ManuscriptPreferences = {
  version: 7,
  notation: "pixiv",
  composition: NovelCompositionSettings.defaults,
  spacing: null,
  showGrid: true,
  editor: true,
  spread: false,
  startPageSide: "right",
  showPageNumber: true,
  startPageNumber: 1,
  exportFormat: ExportSettings.defaults.format,
  bleedMm: ExportSettings.defaults.bleedMm,
  rules: {},
  zoom: 100,
  fit: true,
};

function readJson(key: string): unknown {
  const raw = localStorage.getItem(key);
  return raw === null ? null : JSON.parse(raw);
}

export function loadAppState(): AppState {
  try {
    const result = v.safeParse(AppStateSchema, readJson(APP_STATE_KEY));
    return result.success ? result.output : DEFAULT_APP_STATE;
  } catch {
    return DEFAULT_APP_STATE;
  }
}

export function saveAppState(state: AppState): boolean {
  try {
    localStorage.setItem(APP_STATE_KEY, JSON.stringify(v.parse(AppStateSchema, state)));
    return true;
  } catch {
    return false;
  }
}

export function loadManuscriptPreferences(): ManuscriptPreferences {
  try {
    const stored = readJson(PREFERENCES_KEY);
    const previous = v.safeParse(PreviousA5Schema, stored);
    const migrated = previous.success
      ? {
          ...previous.output,
          composition: {
            ...previous.output.composition,
            page: { ...previous.output.composition.page, topMm: 16.55, bottomMm: 12 },
          },
        }
      : stored;
    // ほかの設定はそのまま残し、書体だけを既定に戻す
    const retired = v.safeParse(RetiredFontPresetSchema, migrated);
    const restored = retired.success
      ? {
          ...retired.output,
          composition: {
            ...retired.output.composition,
            appearance: {
              ...retired.output.composition.appearance,
              fontPreset: NovelCompositionSettings.defaults.appearance.fontPreset,
            },
          },
        }
      : migrated;
    const current = v.safeParse(ManuscriptPreferencesSchema, restored);
    return current.success ? current.output : DEFAULT_MANUSCRIPT_PREFERENCES;
  } catch {
    return DEFAULT_MANUSCRIPT_PREFERENCES;
  }
}

export function saveManuscriptPreferences(preferences: ManuscriptPreferences): boolean {
  try {
    localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify(v.parse(ManuscriptPreferencesSchema, preferences)),
    );
    return true;
  } catch {
    return false;
  }
}

export function loadPage(path: string): number {
  try {
    const raw = sessionStorage.getItem(PAGE_KEY_PREFIX + path);
    if (raw === null) return 0;
    const result = v.safeParse(PageSchema, Number(raw));
    return result.success ? result.output : 0;
  } catch {
    return 0;
  }
}

export function savePage(path: string, page: number): void {
  const result = v.safeParse(PageSchema, page);
  if (!result.success) return;
  try {
    sessionStorage.setItem(PAGE_KEY_PREFIX + path, String(result.output));
  } catch {
    // ページの復元は、できる範囲で行うセッション状態として扱う。
  }
}

/**
 * 題名と著者名は原稿ごとに持つ フォルダーが違っても混ざらないよう、パスではなく id で分ける
 */
export function loadCredits(id: string): ManuscriptCredits {
  try {
    const result = v.safeParse(CreditsSchema, readJson(CREDITS_KEY_PREFIX + id));
    return result.success ? result.output : ManuscriptCredits.none;
  } catch {
    return ManuscriptCredits.none;
  }
}

export function saveCredits(id: string, credits: ManuscriptCredits): boolean {
  try {
    if (credits.title === "" && credits.author === "")
      localStorage.removeItem(CREDITS_KEY_PREFIX + id);
    else localStorage.setItem(CREDITS_KEY_PREFIX + id, JSON.stringify(credits));
    return true;
  } catch {
    return false;
  }
}

/**
 * 名前を変えると id も変わるので、題名と著者名を引き継ぐ
 */
export function moveCredits(from: string, to: string): void {
  // 書き込めなかったときは、元の id の値を消さずに残す
  if (saveCredits(to, loadCredits(from))) saveCredits(from, ManuscriptCredits.none);
}
