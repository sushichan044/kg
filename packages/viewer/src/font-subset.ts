export type FontSubset = Readonly<{
  /**
   * 使う字形だけを残したフォントファイル 字形の番号は元のまま
   */
  data: Uint8Array<ArrayBuffer>;
  /**
   * 横組みの字幅 単位は 1/1000 em
   */
  widthOf: (glyph: number) => number;
  /**
   * 単位は 1/1000 em
   */
  bounds: readonly [number, number, number, number];
  ascent: number;
  descent: number;
}>;

type Pointer = number;

// harfbuzzjs は切り出し用の wasm に JavaScript の窓口を用意していないので、C の関数を直接呼ぶ
type SubsetExports = Readonly<{
  memory: WebAssembly.Memory;
  _initialize: () => void;
  malloc: (size: number) => Pointer;
  hb_blob_create: (
    data: Pointer,
    length: number,
    mode: number,
    userData: Pointer,
    destroy: Pointer,
  ) => Pointer;
  hb_blob_get_data: (blob: Pointer, length: Pointer) => Pointer;
  hb_blob_get_length: (blob: Pointer) => number;
  hb_face_create: (blob: Pointer, index: number) => Pointer;
  hb_face_reference_blob: (face: Pointer) => Pointer;
  hb_set_add: (set: Pointer, value: number) => void;
  hb_subset_input_create_or_fail: () => Pointer;
  hb_subset_input_glyph_set: (input: Pointer) => Pointer;
  hb_subset_input_set: (input: Pointer, type: number) => Pointer;
  hb_subset_input_set_flags: (input: Pointer, flags: number) => void;
  hb_subset_or_fail: (face: Pointer, input: Pointer) => Pointer;
}>;

// hb-blob.h と hb-subset.h の値
const HB_MEMORY_MODE_READONLY = 1;
const HB_SUBSET_FLAGS_RETAIN_GIDS = 0x2;
const HB_SUBSET_SETS_DROP_TABLE_TAG = 3;

// 字形の番号で描く PDF では使わない表 GSUB を残すと、置き換え先の字形まで入る
const UNUSED_TABLES = [
  "BASE",
  "GDEF",
  "GPOS",
  "GSUB",
  "OS/2",
  "cmap",
  "gasp",
  "name",
  "post",
  "vhea",
  "vmtx",
] as const;

let compiled: Promise<WebAssembly.Module> | undefined;

async function compile(): Promise<WebAssembly.Module> {
  const response = await fetch(new URL("harfbuzzjs/dist/harfbuzz-subset.wasm", import.meta.url));
  if (!response.ok) throw new Error(`Failed to load the font subsetter: ${response.status}`);
  // 配信の Content-Type に頼らないよう、compileStreaming は使わない
  return WebAssembly.compile(await response.arrayBuffer());
}

async function loadSubsetter(): Promise<SubsetExports> {
  compiled ??= compile();
  try {
    const { exports } = await WebAssembly.instantiate(await compiled);
    const subsetter = exports as SubsetExports;
    subsetter._initialize();
    return subsetter;
  } catch (error) {
    // 次の書き出しで読み込み直せるようにする
    compiled = undefined;
    throw error;
  }
}

const tagOf = (name: string) => new DataView(new TextEncoder().encode(name).buffer).getUint32(0);

const failOnNull = (pointer: Pointer, action: string): Pointer => {
  if (pointer === 0) throw new Error(`HarfBuzz failed to ${action}`);
  return pointer;
};

/**
 * フォントから、使う字形だけを HarfBuzz で残す
 *
 * 字形の番号を変えないので、組版で得た番号をそのまま PDF に書ける
 */
export async function subsetFont(font: ArrayBuffer, glyphs: Iterable<number>): Promise<FontSubset> {
  // 切り出すたびに使い捨てるので、wasm の中のメモリは個別に解放しない
  const [subsetter, hb] = await Promise.all([loadSubsetter(), import("harfbuzzjs")]);

  const source = failOnNull(subsetter.malloc(font.byteLength), "allocate memory");
  new Uint8Array(subsetter.memory.buffer).set(new Uint8Array(font), source);
  const face = subsetter.hb_face_create(
    subsetter.hb_blob_create(source, font.byteLength, HB_MEMORY_MODE_READONLY, 0, 0),
    0,
  );
  const input = failOnNull(subsetter.hb_subset_input_create_or_fail(), "prepare a subset");
  subsetter.hb_subset_input_set_flags(input, HB_SUBSET_FLAGS_RETAIN_GIDS);
  const dropped = subsetter.hb_subset_input_set(input, HB_SUBSET_SETS_DROP_TABLE_TAG);
  for (const name of UNUSED_TABLES) subsetter.hb_set_add(dropped, tagOf(name));
  const kept = subsetter.hb_subset_input_glyph_set(input);
  for (const glyph of glyphs) subsetter.hb_set_add(kept, glyph);
  const blob = subsetter.hb_face_reference_blob(
    failOnNull(subsetter.hb_subset_or_fail(face, input), "subset the font"),
  );
  const data = new Uint8Array(
    subsetter.memory.buffer,
    subsetter.hb_blob_get_data(blob, 0),
    subsetter.hb_blob_get_length(blob),
  ).slice();

  const original = new hb.Face(new hb.Blob(font));
  const metrics = new hb.Font(original);
  const head = original.referenceTable("head")?.slice();
  if (head === undefined) throw new Error("The font has no head table");
  const headView = new DataView(head.buffer);
  const thousandths = (units: number) => Math.round((units * 1000) / original.upem);
  const { ascender, descender } = metrics.hExtents();
  return {
    data,
    widthOf: (glyph) => thousandths(metrics.glyphHAdvance(glyph)),
    bounds: [
      thousandths(headView.getInt16(36)),
      thousandths(headView.getInt16(38)),
      thousandths(headView.getInt16(40)),
      thousandths(headView.getInt16(42)),
    ],
    ascent: thousandths(ascender),
    descent: thousandths(descender),
  };
}
