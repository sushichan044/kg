import { Extension } from "@tiptap/core";
import type { AnyExtension } from "@tiptap/core";

import { LineNumbers } from "./LineNumbers";
import { ManuscriptDiagnostics } from "./ManuscriptDiagnostics";
import type { ManuscriptDiagnosticsOptions } from "./ManuscriptDiagnostics";
import { ManuscriptNotation } from "./ManuscriptNotation";
import type { ManuscriptNotationOptions } from "./ManuscriptNotation";
import { ManuscriptUpdate } from "./ManuscriptUpdate";
import type { ManuscriptUpdateOptions } from "./ManuscriptUpdate";
import { ParagraphIndent } from "./ParagraphIndent";
import type { ParagraphIndentOptions } from "./ParagraphIndent";
import { PlainText } from "./PlainText";

/**
 * 拡張ごとのオプション false にすると、その拡張を入れない
 */
export type ManuscriptKitOptions = Readonly<{
  plainText: false | undefined;
  lineNumbers: false | undefined;
  paragraphIndent: Partial<ParagraphIndentOptions> | false | undefined;
  manuscriptNotation: Partial<ManuscriptNotationOptions> | false | undefined;
  manuscriptUpdate: Partial<ManuscriptUpdateOptions> | false | undefined;
  manuscriptDiagnostics: Partial<ManuscriptDiagnosticsOptions> | false | undefined;
}>;

/**
 * 原稿を書くための拡張をまとめた TipTap の拡張
 *
 * 段落や取り消しなど、エディタの土台は入れない
 */
export const ManuscriptKit = Extension.create<ManuscriptKitOptions>({
  name: "kgvManuscriptKit",
  addExtensions() {
    const { options } = this;
    const extensions: AnyExtension[] = [];
    if (options.plainText !== false) extensions.push(PlainText);
    if (options.lineNumbers !== false) extensions.push(LineNumbers);
    if (options.paragraphIndent !== false)
      extensions.push(ParagraphIndent.configure(options.paragraphIndent));
    if (options.manuscriptNotation !== false)
      extensions.push(ManuscriptNotation.configure(options.manuscriptNotation));
    if (options.manuscriptUpdate !== false)
      extensions.push(ManuscriptUpdate.configure(options.manuscriptUpdate));
    if (options.manuscriptDiagnostics !== false)
      extensions.push(ManuscriptDiagnostics.configure(options.manuscriptDiagnostics));
    return extensions;
  },
});
