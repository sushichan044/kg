import * as v from "valibot";

import { NovelCompositionSettings } from "../composer/composition-settings";
import { positiveInteger, readonlyObject } from "../internal/schema";

const BookSettingsSchema = readonlyObject({
  composition: NovelCompositionSettings.schema,
  // "next-odd-page" は改丁
  sectionStart: v.picklist(["next-page", "next-odd-page"]),
  firstPageNumber: positiveInteger(),
});

/**
 * 本の組み方。保存できる値だけを持ち、柱などの文字を決める関数は `BookContent` に分ける。
 */
export type BookSettings = v.InferOutput<typeof BookSettingsSchema>;

export const BookSettings = {
  schema: BookSettingsSchema,

  defaults: {
    composition: NovelCompositionSettings.defaults,
    sectionStart: "next-page",
    firstPageNumber: 1,
  } as const satisfies BookSettings,
} as const;
