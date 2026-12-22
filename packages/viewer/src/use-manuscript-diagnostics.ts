import type { Editor } from "@tiptap/core";
import { useEffect } from "react";

import type { ManuscriptOutput } from "./manuscript-session";
// setManuscriptDiagnostics コマンドの型を読み込む
import type {} from "./ManuscriptDiagnostics";

/**
 * UseManuscript の結果が届くたびに、指摘をエディタの本文に表示する
 * エディタには ManuscriptDiagnostics 拡張を入れておく
 *
 * エディタは React の外で状態を持つので、描画後に結果を渡す
 */
export function useManuscriptDiagnostics(
  editor: Editor | null,
  output: Pick<ManuscriptOutput, "composed" | "diagnostics"> | null,
): void {
  useEffect(() => {
    if (editor === null || output === null) return;
    editor.commands.setManuscriptDiagnostics({
      source: output.composed.parsed.source,
      diagnostics: output.diagnostics,
    });
  }, [editor, output]);
}
