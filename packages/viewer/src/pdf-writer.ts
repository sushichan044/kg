type PdfBytes = Uint8Array<ArrayBuffer>;

/**
 * ほかのオブジェクトから指すための番号
 */
export type PdfRef = `${number} 0 R`;

export type PdfWriter = Readonly<{
  /**
   * 中身より先に番号を決める 親と子が互いを指すときに使う
   */
  reserve: () => PdfRef;
  add: (dictionary: string, ref?: PdfRef) => PdfRef;
  /**
   * 圧縮したストリームを足す `entries` は辞書に加える項目
   */
  addStream: (content: PdfBytes, entries?: string) => Promise<PdfRef>;
  finish: (trailer: Readonly<{ root: PdfRef; info: PdfRef; id: string }>) => PdfBytes;
}>;

const encoder = new TextEncoder();

async function deflate(content: PdfBytes): Promise<PdfBytes> {
  const stream = new Blob([content]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * 日本語も書ける文字列 UTF-16 の 16 進で表す
 */
export function pdfText(text: string): string {
  const units = Array.from({ length: text.length }, (_, index) =>
    text.charCodeAt(index).toString(16).padStart(4, "0"),
  );
  return `<feff${units.join("")}>`;
}

/**
 * PDF 1.3 のファイルを組み立てる
 *
 * PDF/X-1a:2001 は PDF 1.3 に限るので、後の版で加わったオブジェクトストリームなどは使わない
 */
export function createPdfWriter(): PdfWriter {
  const bodies: Array<readonly PdfBytes[] | null> = [];
  const reserve = (): PdfRef => `${bodies.push(null)} 0 R`;
  const define = (parts: readonly PdfBytes[], ref = reserve()): PdfRef => {
    bodies[Number.parseInt(ref, 10) - 1] = parts;
    return ref;
  };
  return {
    reserve,
    add: (dictionary, ref) => define([encoder.encode(dictionary)], ref),
    addStream: async (content, entries = "") => {
      const compressed = await deflate(content);
      return define([
        encoder.encode(
          `<< /Length ${compressed.length} /Filter /FlateDecode ${entries} >>\nstream\n`,
        ),
        compressed,
        encoder.encode("\nendstream"),
      ]);
    },
    finish: ({ root, info, id }) => {
      const chunks: PdfBytes[] = [];
      let length = 0;
      const push = (chunk: PdfBytes) => {
        chunks.push(chunk);
        length += chunk.length;
      };
      // 2 行目の印は、バイナリーを含むファイルだと転送ソフトなどに伝える
      push(encoder.encode("%PDF-1.3\n%"));
      push(new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
      const offsets = bodies.map((parts, index) => {
        if (parts === null) throw new Error(`PDF object ${index + 1} is not defined`);
        const offset = length;
        push(encoder.encode(`${index + 1} 0 obj\n`));
        for (const part of parts) push(part);
        push(encoder.encode("\nendobj\n"));
        return `${String(offset).padStart(10, "0")} 00000 n \n`;
      });
      const xref = length;
      const size = bodies.length + 1;
      push(
        encoder.encode(
          `xref\n0 ${size}\n0000000000 65535 f \n${offsets.join("")}` +
            `trailer\n<< /Size ${size} /Root ${root} /Info ${info} /ID [<${id}> <${id}>] >>\n` +
            `startxref\n${xref}\n%%EOF\n`,
        ),
      );
      const file = new Uint8Array(length);
      let offset = 0;
      for (const chunk of chunks) {
        file.set(chunk, offset);
        offset += chunk.length;
      }
      return file;
    },
  };
}
