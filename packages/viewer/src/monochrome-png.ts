// 同人誌の入稿で使う解像度
export const PAGE_IMAGE_DPI = 600;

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

/**
 * 白黒 2 値で {@link PAGE_IMAGE_DPI} の PNG にする
 */
export async function monochromePng(
  image: Pick<ImageData, "width" | "height" | "data">,
): Promise<Uint8Array<ArrayBuffer>> {
  const { width, height, data } = image;
  const rowLength = Math.ceil(width / 8);
  const rows = new Uint8Array((rowLength + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const source = (y * width + x) * 4;
      const alpha = (data[source + 3] ?? 0) / 255;
      const brightness =
        ((data[source] ?? 0) * 0.299 +
          (data[source + 1] ?? 0) * 0.587 +
          (data[source + 2] ?? 0) * 0.114) *
          alpha +
        255 * (1 - alpha);
      if (brightness >= 128) rows[y * (rowLength + 1) + 1 + Math.floor(x / 8)]! |= 0x80 >> (x % 8);
    }
  }
  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  header[8] = 1;
  const resolution = new Uint8Array(9);
  const resolutionView = new DataView(resolution.buffer);
  resolutionView.setUint32(0, PIXELS_PER_METER);
  resolutionView.setUint32(4, PIXELS_PER_METER);
  resolution[8] = 1;
  const pieces = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("pHYs", resolution),
    chunk("IDAT", await zlib(rows)),
    chunk("IEND", new Uint8Array()),
  ];
  const output = new Uint8Array(pieces.reduce((total, piece) => total + piece.length, 0));
  let offset = 0;
  for (const piece of pieces) {
    output.set(piece, offset);
    offset += piece.length;
  }
  return output;
}
