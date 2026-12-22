import type { ManuscriptDiagnostic } from "@sushichan044/kg-core";

import { DiagnosticMessage } from "./DiagnosticMessage";

export type DiagnosticListProps = Readonly<{
  diagnostics: readonly ManuscriptDiagnostic[];
  /**
   * 選択中として示す診断
   */
  activeDiagnosticId?: string | null;
  /**
   * 渡すと、診断ごとに「本文へ移動」ボタンを出す
   */
  onSelect?: (diagnostic: ManuscriptDiagnostic) => void;
  /**
   * 診断が無いときの文言 省略すると何も描画しない
   */
  emptyMessage?: string;
  className?: string;
}>;

export function DiagnosticList({
  diagnostics,
  activeDiagnosticId = null,
  onSelect,
  emptyMessage = "",
  className,
}: DiagnosticListProps) {
  if (diagnostics.length === 0) {
    if (emptyMessage === "") return null;
    return (
      <p className={["kgv-diagnostics-empty", className].filter(Boolean).join(" ")}>
        {emptyMessage}
      </p>
    );
  }

  return (
    <ol className={["kgv-diagnostics", className].filter(Boolean).join(" ")}>
      {diagnostics.map((item) => (
        <li
          key={item.id}
          className="kgv-diagnostic-item"
          data-diagnostic-origin={item.origin.kind}
          data-diagnostic-severity={item.severity}
        >
          <DiagnosticMessage diagnostic={item} />
          {onSelect !== undefined ? (
            <button
              type="button"
              className="kgv-diagnostic-jump"
              aria-label={`${item.location.start.line}行${item.location.start.column}列の本文へ移動`}
              aria-current={item.id === activeDiagnosticId ? "true" : undefined}
              onClick={() => {
                onSelect(item);
              }}
            >
              本文へ移動
            </button>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
