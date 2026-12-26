import { Tooltip } from "@base-ui/react/tooltip";
import type { ManuscriptDiagnostic } from "@sushichan044/kg-core";
import { Fragment, useState } from "react";

import { DiagnosticFixButton, DiagnosticMessage } from "./DiagnosticMessage";

export type DiagnosticPopoverProps = Readonly<{
  /**
   * 吹き出しを添える要素
   */
  anchor: Element;
  diagnostics: readonly ManuscriptDiagnostic[];
  /**
   * Escape などで閉じようとしたときに呼ぶ
   */
  onClose?: () => void;
  /**
   * 渡すと、直し方のある指摘に、直すためのボタンを出す
   */
  onFix?: (diagnostic: ManuscriptDiagnostic) => void;
  /**
   * ポインターが吹き出しに乗っている間は true、離れたら false を渡して呼ぶ
   * `ManuscriptDiagnostics` の onHover が渡す値をそのまま使う
   */
  onHold?: (held: boolean) => void;
}>;

/**
 * 横書きの本文に添える、指摘の吹き出し
 *
 * 祖先で指定した CSS 変数を引き継ぐよう、body の直下ではなく、置かれた場所に描く
 */
export function DiagnosticPopover({
  anchor,
  diagnostics,
  onClose,
  onFix,
  onHold,
}: DiagnosticPopoverProps) {
  const [container, setContainer] = useState<HTMLElement | null>(null);

  return (
    <div ref={setContainer} style={{ position: "absolute" }}>
      <Tooltip.Root
        open
        onOpenChange={(open) => {
          if (!open) onClose?.();
        }}
      >
        <Tooltip.Portal container={container}>
          <Tooltip.Positioner
            className="kgv-diagnostic-positioner"
            anchor={anchor}
            positionMethod="fixed"
            side="bottom"
            align="start"
            sideOffset={6}
            collisionPadding={8}
          >
            <Tooltip.Popup
              className="kgv-diagnostic-popover"
              // ボタンのあるものは tooltip にできない
              role={onFix === undefined ? "tooltip" : "dialog"}
              aria-label="指摘"
              onPointerEnter={() => onHold?.(true)}
              onPointerLeave={() => onHold?.(false)}
            >
              {diagnostics.map((diagnostic) => (
                <Fragment key={diagnostic.id}>
                  <DiagnosticMessage diagnostic={diagnostic} />
                  {onFix === undefined ? null : (
                    <DiagnosticFixButton diagnostic={diagnostic} onFix={onFix} />
                  )}
                </Fragment>
              ))}
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    </div>
  );
}
