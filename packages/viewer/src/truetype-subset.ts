type Table = Uint8Array<ArrayBuffer>;

export type TrueTypeSubset = Readonly<{
  /**
   * 使う字形だけを残したフォントファイル 字形の番号は元のまま
   */
  data: Table;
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

// PDF に埋め込むフォントに要る表 ヒントの表は、フォントが持っているときだけ入れる
const EMBEDDED_TABLES = [
  "cvt ",
  "fpgm",
  "glyf",
  "head",
  "hhea",
  "hmtx",
  "loca",
  "maxp",
  "prep",
] as const;

const COMPOSITE = {
  wordArguments: 0x1,
  scale: 0x8,
  moreComponents: 0x20,
  twoScales: 0x40,
  matrix: 0x80,
} as const;

const CHECKSUM_MAGIC = 0xb1_b0_af_ba;

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function align4(length: number): number {
  return (length + 3) & ~3;
}

function checksum(bytes: Uint8Array): number {
  const padded = new Uint8Array(align4(bytes.length));
  padded.set(bytes);
  const view = viewOf(padded);
  let sum = 0;
  for (let offset = 0; offset < padded.length; offset += 4)
    sum = (sum + view.getUint32(offset)) >>> 0;
  return sum;
}

function readTables(font: ArrayBuffer): ReadonlyMap<string, Table> {
  const view = new DataView(font);
  return new Map(
    Array.from({ length: view.getUint16(4) }, (_, index) => {
      const record = 12 + index * 16;
      const tag = String.fromCharCode(...new Uint8Array(font, record, 4));
      return [
        tag,
        new Uint8Array(font, view.getUint32(record + 8), view.getUint32(record + 12)),
      ] as const;
    }),
  );
}

/**
 * 合成された字形が使う、部品の字形の番号
 */
function componentsOf(glyph: Uint8Array): number[] {
  const view = viewOf(glyph);
  if (glyph.length === 0 || view.getInt16(0) >= 0) return [];
  const components: number[] = [];
  let offset = 10;
  let flags: number;
  do {
    flags = view.getUint16(offset);
    components.push(view.getUint16(offset + 2));
    offset += 4 + (flags & COMPOSITE.wordArguments ? 4 : 2);
    if (flags & COMPOSITE.scale) offset += 2;
    else if (flags & COMPOSITE.twoScales) offset += 4;
    else if (flags & COMPOSITE.matrix) offset += 8;
  } while (flags & COMPOSITE.moreComponents);
  return components;
}

function writeFont(tables: ReadonlyArray<readonly [string, Table]>): Table {
  const headerLength = 12 + tables.length * 16;
  const data = new Uint8Array(
    tables.reduce((length, [, table]) => length + align4(table.length), headerLength),
  );
  const view = viewOf(data);
  const entrySelector = Math.floor(Math.log2(tables.length));
  const searchRange = 2 ** entrySelector * 16;
  view.setUint32(0, 0x0001_0000);
  view.setUint16(4, tables.length);
  view.setUint16(6, searchRange);
  view.setUint16(8, entrySelector);
  view.setUint16(10, tables.length * 16 - searchRange);
  let offset = headerLength;
  let headOffset = 0;
  for (const [index, [tag, table]] of tables.entries()) {
    const record = 12 + index * 16;
    for (let letter = 0; letter < 4; letter += 1) data[record + letter] = tag.charCodeAt(letter);
    view.setUint32(record + 4, checksum(table));
    view.setUint32(record + 8, offset);
    view.setUint32(record + 12, table.length);
    data.set(table, offset);
    if (tag === "head") headOffset = offset;
    offset += align4(table.length);
  }
  view.setUint32(headOffset + 8, (CHECKSUM_MAGIC - checksum(data)) >>> 0);
  return data;
}

/**
 * TrueType フォントから、使う字形だけを残す
 *
 * 字形の番号を変えないので、組版で得た番号をそのまま PDF に書ける。使わない字形は長さ 0 にする
 */
export function subsetTrueType(font: ArrayBuffer, glyphs: Iterable<number>): TrueTypeSubset {
  const tables = readTables(font);
  const table = (tag: string): Table => {
    const found = tables.get(tag);
    if (found === undefined) throw new Error(`The font has no ${tag} table`);
    return found;
  };
  const glyf = table("glyf");
  const head = table("head").slice();
  const headView = viewOf(head);
  const hhea = viewOf(table("hhea"));
  const hmtx = viewOf(table("hmtx"));
  const loca = viewOf(table("loca"));
  const glyphCount = viewOf(table("maxp")).getUint16(4);
  const longOffsets = headView.getInt16(50) === 1;
  const offsetOf = (glyph: number) =>
    longOffsets ? loca.getUint32(glyph * 4) : loca.getUint16(glyph * 2) * 2;
  const outlineOf = (glyph: number) => glyf.subarray(offsetOf(glyph), offsetOf(glyph + 1));

  // 0 番は字形の無い字を表し、フォントに必ず要る
  const kept = new Set([0, ...glyphs]);
  // Set は、回している間に加えた値も回る
  for (const glyph of kept)
    for (const component of componentsOf(outlineOf(glyph))) kept.add(component);

  const newLoca = new Uint8Array((glyphCount + 1) * 4);
  const newLocaView = viewOf(newLoca);
  const outlines: Array<readonly [number, Uint8Array]> = [];
  let length = 0;
  for (let glyph = 0; glyph < glyphCount; glyph += 1) {
    newLocaView.setUint32(glyph * 4, length);
    if (!kept.has(glyph)) continue;
    const outline = outlineOf(glyph);
    outlines.push([length, outline]);
    length += align4(outline.length);
  }
  newLocaView.setUint32(glyphCount * 4, length);
  const newGlyf = new Uint8Array(length);
  for (const [offset, outline] of outlines) newGlyf.set(outline, offset);
  headView.setUint32(8, 0);
  headView.setInt16(50, 1);

  const replaced = new Map<string, Table>([
    ["glyf", newGlyf],
    ["head", head],
    ["loca", newLoca],
  ]);
  const unitsPerEm = headView.getUint16(18);
  const thousandths = (units: number) => Math.round((units * 1000) / unitsPerEm);
  const metricCount = hhea.getUint16(34);
  return {
    data: writeFont(
      EMBEDDED_TABLES.flatMap((tag) => {
        const content = replaced.get(tag) ?? tables.get(tag);
        return content === undefined ? [] : [[tag, content] as const];
      }),
    ),
    widthOf: (glyph) => thousandths(hmtx.getUint16(Math.min(glyph, metricCount - 1) * 4)),
    bounds: [
      thousandths(headView.getInt16(36)),
      thousandths(headView.getInt16(38)),
      thousandths(headView.getInt16(40)),
      thousandths(headView.getInt16(42)),
    ],
    ascent: thousandths(hhea.getInt16(4)),
    descent: thousandths(hhea.getInt16(6)),
  };
}
