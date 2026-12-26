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

export function DiagnosticMessage({
  diagnostic,
  active = false,
  onSelect,
}: Readonly<{
  diagnostic: ManuscriptDiagnostic;
  active?: boolean;
  /**
   * 渡すと、位置の表示を、本文へ移動するボタンにする
   */
  onSelect?: (diagnostic: ManuscriptDiagnostic) => void;
}>) {
  const { line, column } = diagnostic.location.start;
  const location = `${line}行 ${column}列`;
  return (
    <div className="kgv-diagnostic-message">
      <p className="kgv-diagnostic-location">
        {onSelect === undefined ? (
          location
        ) : (
          <button
            type="button"
            className="kgv-diagnostic-jump"
            aria-label={`${line}行${column}列の本文へ移動`}
            aria-current={active ? "true" : undefined}
            onClick={() => {
              onSelect(diagnostic);
            }}
          >
            {location}
          </button>
        )}
      </p>
      <p className="kgv-diagnostic-description">{diagnostic.message}</p>
    </div>
  );
}
