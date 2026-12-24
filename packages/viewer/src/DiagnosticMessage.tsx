import type { ManuscriptDiagnostic, TextEdit } from "@sushichan044/kg-core";

export type FixDiagnostic = (diagnostic: ManuscriptDiagnostic) => void;

function describeEdit({ range, text }: TextEdit): string {
  if (text === "") return "削除する";
  const shown = text === "　" ? "全角スペース" : `「${text}」`;
  return range.start === range.end ? `${shown}を入れる` : `${shown}に直す`;
}

/**
 * 指摘を直すボタン 直し方の無い指摘では何も描画しない
 */
export function DiagnosticFixButton({
  diagnostic,
  onFix,
}: Readonly<{ diagnostic: ManuscriptDiagnostic; onFix: FixDiagnostic }>) {
  const edit = diagnostic.fix ?? diagnostic.suggestion;
  if (edit === undefined) return null;
  return (
    <button
      type="button"
      className="kgv-diagnostic-fix"
      onClick={() => {
        onFix(diagnostic);
      }}
    >
      {describeEdit(edit)}
    </button>
  );
}

export function DiagnosticMessage({ diagnostic }: Readonly<{ diagnostic: ManuscriptDiagnostic }>) {
  return (
    <div className="kgv-diagnostic-message">
      <p className="kgv-diagnostic-location">
        {diagnostic.location.start.line}行 {diagnostic.location.start.column}列
      </p>
      <p className="kgv-diagnostic-description">{diagnostic.message}</p>
    </div>
  );
}
