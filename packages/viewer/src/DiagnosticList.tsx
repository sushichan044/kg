import type { ManuscriptDiagnostic } from "@sushichan044/kg-core";

import { joinClassNames } from "./class-names";
import { DiagnosticFixButton, DiagnosticMessage } from "./DiagnosticMessage";

export type DiagnosticListProps = Readonly<{
  diagnostics: readonly ManuscriptDiagnostic[];
  /**
   * 選択中として示す診断
   */
  activeDiagnosticId?: string | null;
  /**
   * 渡すと、診断の位置を、本文へ移動するボタンにする
   */
  onSelect?: (diagnostic: ManuscriptDiagnostic) => void;
  /**
   * 渡すと、直し方のある診断に、直すためのボタンを出す
   */
  onFix?: (diagnostic: ManuscriptDiagnostic) => void;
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
  onFix,
  emptyMessage = "",
  className,
}: DiagnosticListProps) {
  if (diagnostics.length === 0) {
    if (emptyMessage === "") return null;
    return <p className={joinClassNames("kgv-diagnostics-empty", className)}>{emptyMessage}</p>;
  }

  return (
    <ol className={joinClassNames("kgv-diagnostics", className)}>
      {diagnostics.map((item) => (
        <li
          key={item.id}
          className="kgv-diagnostic-item"
          data-diagnostic-origin={item.origin.kind}
          data-diagnostic-severity={item.severity}
          data-selectable={onSelect === undefined ? undefined : ""}
          onClick={(event) => {
            // ボタンはそれぞれで処理する 文章を選んだだけのときは移動しない
            if (event.target instanceof Element && event.target.closest("button") !== null) return;
            if (window.getSelection()?.isCollapsed === false) return;
            onSelect?.(item);
          }}
        >
          <DiagnosticMessage
            diagnostic={item}
            active={item.id === activeDiagnosticId}
            {...(onSelect === undefined ? {} : { onSelect })}
          />
          {onFix === undefined ? null : <DiagnosticFixButton diagnostic={item} onFix={onFix} />}
        </li>
      ))}
    </ol>
  );
}
