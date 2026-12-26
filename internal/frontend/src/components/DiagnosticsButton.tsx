import DiagnosticsIcon from "~icons/lucide/message-square-warning";

import { IconButton } from "./IconButton";

type DiagnosticsButtonProps = Readonly<{
  count: number;
  onClick: () => void;
}>;

export function DiagnosticsButton({ count, onClick }: DiagnosticsButtonProps) {
  return (
    <IconButton label={`指摘 ${count}件`} className="diagnostics-trigger" onClick={onClick}>
      <DiagnosticsIcon aria-hidden="true" />
      {/* 数の有無でほかのボタンが動かないよう、無いときも場所を残す */}
      <span>{count === 0 ? null : count}</span>
    </IconButton>
  );
}
