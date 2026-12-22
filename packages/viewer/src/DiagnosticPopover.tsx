import { Tooltip } from "@base-ui/react/tooltip";
import type { ManuscriptDiagnostic } from "@sushichan044/kg-core";

import { DiagnosticMessage } from "./DiagnosticMessage";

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
}>;

/**
 * 横書きの本文に添える、指摘の吹き出し
 */
export function DiagnosticPopover({ anchor, diagnostics, onClose }: DiagnosticPopoverProps) {
  return (
    <Tooltip.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose?.();
      }}
    >
      <Tooltip.Portal>
        <Tooltip.Positioner
          className="kgv-diagnostic-positioner"
          anchor={anchor}
          positionMethod="fixed"
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={8}
        >
          <Tooltip.Popup className="kgv-diagnostic-popover" role="tooltip" aria-label="診断">
            {diagnostics.map((diagnostic) => (
              <DiagnosticMessage key={diagnostic.id} diagnostic={diagnostic} />
            ))}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
