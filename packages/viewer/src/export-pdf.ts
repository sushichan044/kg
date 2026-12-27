import { FontPreset, ManuscriptResult } from "@sushichan044/kg-core";
import type { NovelComposedManuscript } from "@sushichan044/kg-core";

import { subsetFont } from "./font-subset";
import { createHarfBuzzShaper } from "./harfbuzz-shaper";
import { createPagePlacer } from "./page-glyphs";
import type { PlacedGlyph } from "./page-glyphs";
import { pageSideAt } from "./page-style";
import { createPdfWriter, pdfText } from "./pdf-writer";
import type { PdfRef, PdfWriter } from "./pdf-writer";
import type { RenderTypography } from "./typography";

export type ExportPdfOptions = Readonly<{
  /**
   * 原稿全体の組版結果
   */
  composed: NovelComposedManuscript;
  /**
   * 組版に使った書体
   */
  typography: RenderTypography;
  /**
   * 文書の題名 PDF/X-1a では省けない
   */
  title: string;
  /**
   * 1 ページ目を置く側 既定は `"right"`
   */
  startPageSide?: "left" | "right";
  /**
   * ノンブルを描く 既定は `true`
   */
  showPageNumber?: boolean;
  /**
   * 1 ページ目のノンブル 既定は `1`
   */
  startPageNumber?: number;
  /**
   * 仕上がりの外に四方へ足す塗り足しの幅 既定は 0 で、ページは仕上がりの大きさになる
   */
  bleedMm?: number;
  /**
   * 書き出しを途中でやめるためのシグナル
   */
  signal?: AbortSignal;
}>;

/**
 * 書体に字形が無く、PDF に埋め込めない字
 */
export type MissingGlyph = Readonly<{
  text: string;
  /**
   * 出てくるページ 0 から数える
   */
  pages: readonly number[];
}>;

export type PdfExportError = Readonly<{
  kind: "missing-glyphs";
  glyphs: readonly MissingGlyph[];
}>;

const DESCRIBED_GLYPHS = 5;

export const PdfExportError = {
  /**
   * 書き手に見せるための文章
   */
  describe: ({ glyphs }: PdfExportError): string => {
    const described = glyphs
      .slice(0, DESCRIBED_GLYPHS)
      .map(({ text, pages }) => `「${text}」（${(pages[0] ?? 0) + 1}ページ）`)
      .join("");
    const rest = glyphs.length - DESCRIBED_GLYPHS;
    return `選んだ書体に無い字があります。${described}${rest > 0 ? `ほか${rest}字` : ""}`;
  },
} as const;

const POINTS_PER_MM = 72 / 25.4;
// 斜体の書体が無いので傾けて描く ブラウザーが作る斜体の角度に合わせる
const SLANT = Math.tan((14 * Math.PI) / 180);
// 太字の書体が無いときに輪郭に足す線の太さ 1 em に対する比
const EMBOLDEN_EM = 1 / 32;

const number = (value: number) => String(Number(value.toFixed(4)));
const points = (mm: number) => number(mm * POINTS_PER_MM);
const box = (...edges: readonly [number, number, number, number]) =>
  `[${edges.map(points).join(" ")}]`;

const fontKey = ({ weight }: PlacedGlyph) => (weight === 700 ? "F7" : "F4");

/**
 * 字形の並びを描く命令 色は墨だけを使う
 */
function drawGlyphs(
  glyphs: readonly PlacedGlyph[],
  { heightMm, bleedMm }: Readonly<{ heightMm: number; bleedMm: number }>,
): string {
  const commands = ["0 g 0 G", "BT"];
  let font = "";
  let embolden: number | null = null;
  for (const glyph of glyphs) {
    const key = fontKey(glyph);
    if (key !== font) {
      commands.push(`/${key} 1 Tf`);
      font = key;
    }
    const stroke = glyph.embolden ? glyph.sizeMm * EMBOLDEN_EM : null;
    if (stroke !== embolden) {
      commands.push(stroke === null ? "0 Tr" : `2 Tr ${points(stroke)} w`);
      embolden = stroke;
    }
    const size = glyph.sizeMm * POINTS_PER_MM;
    const wide = size * glyph.scaleX;
    const lean = glyph.slant ? size * SLANT : 0;
    const matrix = glyph.sideways ? [0, -wide, size, -lean] : [wide, 0, lean, size];
    const position = `${points(glyph.xMm + bleedMm)} ${points(heightMm - glyph.yMm + bleedMm)}`;
    const id = glyph.id.toString(16).padStart(4, "0");
    commands.push(`${matrix.map(number).join(" ")} ${position} Tm <${id}> Tj`);
  }
  commands.push("ET");
  return commands.join("\n");
}

// 同じ書体の別の部分を埋め込んだ PDF と混ざらないよう、使う字形から決める 6 字の印
function subsetTag(glyphs: readonly number[]): string {
  let hash = 0;
  for (const glyph of glyphs) hash = (Math.imul(hash, 31) + glyph) >>> 0;
  return Array.from({ length: 6 }, (_, index) =>
    String.fromCodePoint(65 + (Math.floor(hash / 26 ** index) % 26)),
  ).join("");
}

async function embedFont(
  pdf: PdfWriter,
  file: ArrayBuffer,
  name: string,
  used: ReadonlySet<number>,
): Promise<PdfRef> {
  const glyphs = [...used].sort((left, right) => left - right);
  const subset = await subsetFont(file, glyphs);
  const fullName = `${subsetTag(glyphs)}+${name}`;
  const program = await pdf.addStream(subset.data, `/Length1 ${subset.data.length}`);
  const descriptor = pdf.add(
    `<< /Type /FontDescriptor /FontName /${fullName} /Flags 4 /FontBBox [${subset.bounds.join(" ")}]` +
      ` /ItalicAngle 0 /Ascent ${subset.ascent} /Descent ${subset.descent}` +
      ` /CapHeight ${subset.ascent} /StemV 80 /FontFile2 ${program} >>`,
  );
  const widths = glyphs.map((glyph) => `${glyph} [${subset.widthOf(glyph)}]`).join(" ");
  const descendant = pdf.add(
    `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${fullName}` +
      ` /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>` +
      ` /FontDescriptor ${descriptor} /W [${widths}] /CIDToGIDMap /Identity >>`,
  );
  return pdf.add(
    `<< /Type /Font /Subtype /Type0 /BaseFont /${fullName} /Encoding /Identity-H` +
      ` /DescendantFonts [${descendant}] >>`,
  );
}

function pdfDate(date: Date): string {
  return `(D:${date.toISOString().replaceAll(/[-:T]/g, "").slice(0, 14)}Z)`;
}

/**
 * 全ページを、印刷所に入稿できる PDF/X-1a:2001 の PDF にする
 *
 * 文字は墨 1 色（K 100%）で、使った書体を埋め込む。マス目や診断は入らない
 */
export async function exportPdf({
  composed,
  typography,
  title,
  startPageSide = "right",
  showPageNumber = true,
  startPageNumber = 1,
  bleedMm = 0,
  signal = new AbortController().signal,
}: ExportPdfOptions): Promise<ManuscriptResult<Uint8Array<ArrayBuffer>, PdfExportError>> {
  if (!Number.isFinite(bleedMm) || bleedMm < 0)
    throw new RangeError("bleedMm must be a non-negative finite number");
  const { pages, geometry } = composed.layout;
  const font = FontPreset.of(composed.settings.appearance.fontPreset);
  const files = await Promise.all(
    typography.fontFaces.map(async ({ src, weight }) => {
      const response = await fetch(src, { signal });
      return { weight, data: await response.arrayBuffer() };
    }),
  );
  if (typography.fontPreset !== font.id || files.length === 0)
    throw new Error("The typography does not match the composed manuscript");

  const shaper = await createHarfBuzzShaper(files);
  const drawn: Array<readonly PlacedGlyph[]> = [];
  const missing = new Map<string, Set<number>>();
  try {
    const place = createPagePlacer({
      composed,
      font,
      shaper,
      weights: new Set(files.map(({ weight }) => weight)),
    });
    for (const index of pages.keys()) {
      signal.throwIfAborted();
      const page = place(
        index,
        pageSideAt(index, startPageSide),
        showPageNumber ? startPageNumber + index : null,
      );
      drawn.push(page.glyphs);
      for (const text of page.missing)
        missing.set(text, (missing.get(text) ?? new Set()).add(index));
    }
  } finally {
    shaper.dispose();
  }
  if (missing.size > 0)
    return ManuscriptResult.fail({
      kind: "missing-glyphs",
      glyphs: [...missing].map(([text, found]) => ({ text, pages: [...found] })),
    });

  const pdf = createPdfWriter();
  const fonts = await Promise.all(
    files.flatMap(({ weight, data }) => {
      const used = new Set(
        drawn.flatMap((glyphs) =>
          glyphs.flatMap((glyph) => (glyph.weight === weight ? glyph.id : [])),
        ),
      );
      if (used.size === 0) return [];
      const name = `${font.fontName}-${weight === 700 ? "Bold" : "Regular"}`;
      return [
        embedFont(pdf, data, name, used).then(
          (ref) => `/${weight === 700 ? "F7" : "F4"} ${ref}` as const,
        ),
      ];
    }),
  );
  const width = geometry.paperWidthMm;
  const height = geometry.paperHeightMm;
  const media = box(0, 0, width + bleedMm * 2, height + bleedMm * 2);
  const trim = box(bleedMm, bleedMm, width + bleedMm, height + bleedMm);
  const tree = pdf.reserve();
  const encoder = new TextEncoder();
  const pageRefs = await Promise.all(
    drawn.map(async (glyphs) => {
      const content = await pdf.addStream(
        encoder.encode(drawGlyphs(glyphs, { heightMm: height, bleedMm })),
      );
      return pdf.add(
        `<< /Type /Page /Parent ${tree} /MediaBox ${media} /BleedBox ${media} /TrimBox ${trim}` +
          ` /Resources << /ProcSet [/PDF /Text] /Font << ${fonts.join(" ")} >> >> /Contents ${content} >>`,
      );
    }),
  );
  signal.throwIfAborted();
  pdf.add(`<< /Type /Pages /Count ${pageRefs.length} /Kids [${pageRefs.join(" ")}] >>`, tree);
  // 登録済みの印刷条件は、名前だけで指せて、ICC プロファイルを埋め込まなくてよい
  const root = pdf.add(
    `<< /Type /Catalog /Pages ${tree} /OutputIntents [<< /Type /OutputIntent /S /GTS_PDFX` +
      ` /OutputConditionIdentifier (JC200103) /RegistryName (http://www.color.org)` +
      ` /Info (Japan Color 2001 Coated) >>] >>`,
  );
  const now = pdfDate(new Date());
  const info = pdf.add(
    `<< /Title ${pdfText(title)} /Creator (kg) /Producer (kg) /CreationDate ${now} /ModDate ${now}` +
      ` /Trapped /False /GTS_PDFXVersion (PDF/X-1:2001) /GTS_PDFXConformance (PDF/X-1a:2001) >>`,
  );
  const id = crypto.randomUUID().replaceAll("-", "");
  return ManuscriptResult.succeed(pdf.finish({ root, info, id }));
}
