import type * as v from "valibot";

import { readonlyArray, readonlyObject } from "../internal/schema";
import { createTrustedValues } from "../internal/trusted-values";
import { CompositionStatistics } from "./composition-statistics";
import { ManuscriptGeometry } from "./manuscript-geometry";
import { NovelPage } from "./novel-page";

const NovelLayoutSchema = readonlyObject({
  pages: readonlyArray(NovelPage.schema),
  geometry: ManuscriptGeometry.schema,
  stats: CompositionStatistics.schema,
});

export type NovelLayout = v.InferOutput<typeof NovelLayoutSchema>;

const trustedLayouts = createTrustedValues(NovelLayoutSchema);

export const NovelLayout = {
  schema: trustedLayouts.schema,

  /**
   * 組み込みのコンポーザーが組み立てたレイアウトを、境界で形を調べ直さずに通す。
   */
  trust: trustedLayouts.trust,
} as const;
