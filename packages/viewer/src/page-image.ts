// 同人誌の入稿で使う解像度
export const PAGE_IMAGE_DPI = 600;

export type PageImageFormat = "png" | "bmp";

/**
 * `"monochrome"` は白黒 2 値（1 bit）、`"grayscale"` は 256 階調（8 bit）
 */
export type PageImageColor = "monochrome" | "grayscale";

type Pixels = Pick<ImageData, "width" | "height" | "data">;

/**
 * 上の行から順に並べた画素 1 画素は `bitDepth` ビットで、値が大きいほど白い
 */
type GrayRows = Readonly<{
  width: number;
  height: number;
  bitDepth: 1 | 8;
  rows: readonly Uint8Array[];
}>;

const PIXELS_PER_METER = Math.round(PAGE_IMAGE_DPI / 0.0254);

function chunk(name: string, data: Uint8Array): Uint8Array {
  const result = new Uint8Array(data.length + 12);
  const view = new DataView(result.buffer);
  view.setUint32(0, data.length);
  result.set(new TextEncoder().encode(name), 4);
  result.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of result.subarray(4, data.length + 8)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320);
  }
  view.setUint32(data.length + 8, (crc ^ 0xffffffff) >>> 0);
  return result;
}

// PNG の IDAT は zlib 形式で、CompressionStream の "deflate" がその形式を返す
async function zlib(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const compressed = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(compressed).arrayBuffer());
}

function toGrayRows({ width, height, data }: Pixels, color: PageImageColor): GrayRows {
  const bitDepth = color === "monochrome" ? 1 : 8;
  const rows = Array.from({ length: height }, (_, y) => {
    const row = new Uint8Array(Math.ceil((width * bitDepth) / 8));
    for (let x = 0; x < width; x += 1) {
      const source = (y * width + x) * 4;
      const alpha = (data[source + 3] ?? 0) / 255;
      const brightness =
        ((data[source] ?? 0) * 0.299 +
          (data[source + 1] ?? 0) * 0.587 +
          (data[source + 2] ?? 0) * 0.114) *
          alpha +
        255 * (1 - alpha);
      if (bitDepth === 8) row[x] = Math.round(brightness);
      else if (brightness >= 128) row[Math.floor(x / 8)]! |= 0x80 >> (x % 8);
    }
    return row;
  });
  return { width, height, bitDepth, rows };
}

function concat(pieces: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(pieces.reduce((total, piece) => total + piece.length, 0));
  let offset = 0;
  for (const piece of pieces) {
    output.set(piece, offset);
    offset += piece.length;
  }
  return output;
}

async function encodePng({
  width,
  height,
  bitDepth,
  rows,
}: GrayRows): Promise<Uint8Array<ArrayBuffer>> {
  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  header[8] = bitDepth;
  const resolution = new Uint8Array(9);
  const resolutionView = new DataView(resolution.buffer);
  resolutionView.setUint32(0, PIXELS_PER_METER);
  resolutionView.setUint32(4, PIXELS_PER_METER);
  resolution[8] = 1;
  // 各行の先頭に、行のフィルターの種類（0 はフィルターなし）を置く
  const noFilter = new Uint8Array(1);
  return concat([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("pHYs", resolution),
    chunk("IDAT", await zlib(concat(rows.flatMap((row) => [noFilter, row])))),
    chunk("IEND", new Uint8Array()),
  ]);
}

const BMP_FILE_HEADER_BYTES = 14;
const BMP_INFO_HEADER_BYTES = 40;

function encodeBmp({ width, height, bitDepth, rows }: GrayRows): Uint8Array<ArrayBuffer> {
  const paletteOffset = BMP_FILE_HEADER_BYTES + BMP_INFO_HEADER_BYTES;
  const colors = 2 ** bitDepth;
  const pixelOffset = paletteOffset + colors * 4;
  // BMP の行は 4 バイトの倍数にそろえる
  const stride = Math.ceil((width * bitDepth) / 32) * 4;
  const bmp = new Uint8Array(pixelOffset + stride * height);
  const view = new DataView(bmp.buffer);

  bmp.set(new TextEncoder().encode("BM"));
  view.setUint32(2, bmp.length, true);
  view.setUint32(10, pixelOffset, true);

  view.setUint32(14, BMP_INFO_HEADER_BYTES, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true); // プレーンの数
  view.setUint16(28, bitDepth, true);
  view.setUint32(34, stride * height, true);
  view.setInt32(38, PIXELS_PER_METER, true);
  view.setInt32(42, PIXELS_PER_METER, true);
  view.setUint32(46, colors, true);

  for (let index = 0; index < colors; index += 1) {
    const level = (index * 255) / (colors - 1);
    bmp.set([level, level, level], paletteOffset + index * 4);
  }
  // 高さが正の BMP は、下の行から順に並べる
  for (const [y, row] of rows.entries()) bmp.set(row, pixelOffset + (height - 1 - y) * stride);
  return bmp;
}

/**
 * {@link PAGE_IMAGE_DPI} の画像ファイルにする
 */
export async function encodePageImage(
  image: Pixels,
  { format, color }: Readonly<{ format: PageImageFormat; color: PageImageColor }>,
): Promise<Uint8Array<ArrayBuffer>> {
  const gray = toGrayRows(image, color);
  return format === "png" ? encodePng(gray) : encodeBmp(gray);
}
