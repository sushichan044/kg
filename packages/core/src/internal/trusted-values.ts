import * as v from "valibot";

/**
 * Core 自身が作った値か、すでに検証した値を覚えておく。
 *
 * 10 万字の原稿は書記素だけで数十万個のオブジェクトになり、段階の境界を越えるたびに
 * スキーマで調べ直すと、処理そのものより時間がかかる。値は読み取り専用なので、一度確かめれば足りる。
 * 作り直した値（スプレッドや structured clone の結果）は別のオブジェクトなので、改めて検証される。
 */
export type TrustedValues<T extends object> = Readonly<{
  /**
   * 信頼した値はそのまま通し、それ以外は元のスキーマで検証する。
   */
  schema: v.GenericSchema<unknown, T>;
  trust: (value: T) => T;
}>;

export function createTrustedValues<T extends object>(
  schema: v.GenericSchema<unknown, T>,
): TrustedValues<T> {
  const trusted = new WeakSet<object>();
  const isTrusted = (value: unknown): value is T =>
    typeof value === "object" && value !== null && trusted.has(value);
  const accepted = v.custom<T>(isTrusted);

  return {
    schema: v.lazy((value) => (isTrusted(value) ? accepted : schema)),
    trust: (value) => {
      trusted.add(value);
      return value;
    },
  };
}
