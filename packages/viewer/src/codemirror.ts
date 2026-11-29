import { linter } from "@codemirror/lint";
import type { ManuscriptDiagnostic } from "@sushichan044/kg-core";

type AnalyzeManuscript = (
  source: string,
) => readonly ManuscriptDiagnostic[] | Promise<readonly ManuscriptDiagnostic[]>;

/**
 * Connect manuscript diagnostics to CodeMirror's lint state. The analyzer receives the
 * document snapshot when lint runs, and its ranges must refer to that exact source.
 */
export function manuscriptLinter(
  analyze: AnalyzeManuscript,
  config?: Parameters<typeof linter>[1],
): ReturnType<typeof linter> {
  return linter(async (view) => {
    const diagnostics = await analyze(view.state.doc.toString());
    return diagnostics.map(({ range, severity, origin, message }) => ({
      from: range.source.start,
      to: range.source.end,
      severity,
      source: origin.id,
      message,
    }));
  }, config);
}
