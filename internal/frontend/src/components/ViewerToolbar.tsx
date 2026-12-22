import type { NovelComposedManuscript } from "@sushichan044/kg-core";
import DownloadIcon from "~icons/lucide/download";
import DiagnosticsIcon from "~icons/lucide/message-square-warning";
import PanelLeftIcon from "~icons/lucide/panel-left";
import SearchIcon from "~icons/lucide/search";

import { classNames } from "./class-names";
import { IconButton } from "./IconButton";
import { ZoomControls } from "./ZoomControls";
import type { ZoomControlsProps } from "./ZoomControls";

type ViewerToolbarProps = ZoomControlsProps &
  Readonly<{
    documentLabel: string;
    composed: NovelComposedManuscript | null;
    diagnosticCount: number;
    onDiagnosticsOpen: () => void;
    sidebarOpen: boolean;
    onSidebarToggle: () => void;
    onFilesOpen: () => void;
    onExport: () => void;
    exporting: boolean;
  }>;

export function ViewerToolbar({
  documentLabel,
  composed,
  diagnosticCount,
  onDiagnosticsOpen,
  sidebarOpen,
  onSidebarToggle,
  onFilesOpen,
  onExport,
  exporting,
  ...zoomProps
}: ViewerToolbarProps) {
  return (
    <div className={classNames("toolbar-container", zoomProps.className)}>
      <div className="toolbar">
        <IconButton
          label="サイドバー"
          aria-expanded={sidebarOpen}
          aria-controls="workspace-sidebar"
          onClick={onSidebarToggle}
        >
          <PanelLeftIcon aria-hidden="true" />
        </IconButton>
        <IconButton
          label="ファイルを検索"
          shortcut="⌘K / Ctrl K"
          aria-keyshortcuts="Meta+K Control+K"
          className="file-search-trigger"
          onClick={onFilesOpen}
        >
          <SearchIcon aria-hidden="true" />
        </IconButton>
        <div className="toolbar-document">
          <strong className="toolbar-label" title={documentLabel}>
            {documentLabel}
          </strong>
          {composed !== null ? (
            <span className="toolbar-summary">
              {composed.layout.stats.chars}字・{composed.layout.stats.pages}ページ
            </span>
          ) : null}
        </div>
        <div className="toolbar-actions">
          <ZoomControls {...zoomProps} className={undefined} />
          <IconButton
            label="PNGをZIPで出力"
            disabled={composed === null || exporting}
            onClick={onExport}
          >
            <DownloadIcon aria-hidden="true" />
          </IconButton>
          <IconButton
            label={`診断 ${diagnosticCount}件`}
            className="diagnostics-trigger"
            onClick={onDiagnosticsOpen}
          >
            <DiagnosticsIcon aria-hidden="true" /> <span>{diagnosticCount}</span>
          </IconButton>
        </div>
      </div>
    </div>
  );
}
