import { ManuscriptResult } from "@sushichan044/kg-core";
import type { FontPresetId } from "@sushichan044/kg-core";

import { loadFontFiles } from "./font-files";
import type { FontFile, FontUrls, TypographyLoadError } from "./font-files";
import { createHarfBuzzShaper } from "./harfbuzz-shaper";
import type { HarfBuzzShaper } from "./harfbuzz-shaper";

type FontShaper = Readonly<{ files: readonly FontFile[]; shaper: HarfBuzzShaper }>;

/**
 * 書体のファイルと、それで字形を測るシェーパーを読み込む。DOM を使わないので、Worker でも動く。
 */
export async function loadFontShaper(
  fontPreset: FontPresetId,
  fontUrls?: FontUrls,
): Promise<ManuscriptResult<FontShaper, TypographyLoadError>> {
  const files = await loadFontFiles(fontPreset, fontUrls);
  if (!files.ok) return files;
  try {
    const shaper = await createHarfBuzzShaper(files.value);
    return ManuscriptResult.succeed({ files: files.value, shaper });
  } catch {
    return ManuscriptResult.fail({ kind: "shaper-load" });
  }
}
