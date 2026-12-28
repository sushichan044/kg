import type { NovelComposedManuscript } from "@sushichan044/kg-core";
import DownloadIcon from "~icons/lucide/download";
import PanelLeftIcon from "~icons/lucide/panel-left";
import EditIcon from "~icons/lucide/pencil";
import SearchIcon from "~icons/lucide/search";

import type { Draft } from "../draft";
import { classNames } from "./class-names";
import { DiagnosticsButton } from "./DiagnosticsButton";
import { FileNameButton } from "./FileNameButton";
import { IconButton } from "./IconButton";
import { ManuscriptStats } from "./ManuscriptStats";
import { SaveStatus } from "./SaveStatus";
import { ZoomControls } from "./ZoomControls";
import type { ZoomControlsProps } from "./ZoomControls";

const SEARCH_SHORTCUT = /Mac|iPhone|iPad/u.test(navigator.userAgent) ? "⌘K" : "Ctrl+K";

type ViewerToolbarProps = ZoomControlsProps &
  Readonly<{
    documentLabel: string;
    draft: Draft;
    editorOpen: boolean;
    onEditorToggle: () => void;
    composed: NovelComposedManuscript | null;
    diagnosticCount: number;
    onDiagnosticsOpen: () => void;
    sidebarOpen: boolean;
    onSidebarToggle: () => void;
    onFilesOpen: () => void;
    onRename: () => void;
    onExportOpen: () => void;
    exportable: boolean;
  }>;

export function ViewerToolbar({
  documentLabel,
  draft,
  editorOpen,
  onEditorToggle,
  composed,
  diagnosticCount,
  onDiagnosticsOpen,
  sidebarOpen,
  onSidebarToggle,
  onFilesOpen,
  onRename,
  onExportOpen,
  exportable,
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
          shortcut={SEARCH_SHORTCUT}
          aria-keyshortcuts="Meta+K Control+K"
          className="file-search-trigger"
          onClick={onFilesOpen}
        >
          <SearchIcon aria-hidden="true" />
        </IconButton>
        <div className="toolbar-document">
          <FileNameButton className="toolbar-label" path={documentLabel} onClick={onRename}>
            {documentLabel}
          </FileNameButton>
          {composed !== null ? <ManuscriptStats {...composed.layout.stats} /> : null}
          <SaveStatus draft={draft} />
        </div>
        <div className="toolbar-actions">
          <IconButton label="編集" aria-pressed={editorOpen} onClick={onEditorToggle}>
            <EditIcon aria-hidden="true" />
          </IconButton>
          <ZoomControls {...zoomProps} className={undefined} />
          <IconButton label="書き出し" disabled={!exportable} onClick={onExportOpen}>
            <DownloadIcon aria-hidden="true" />
          </IconButton>
          <DiagnosticsButton count={diagnosticCount} onClick={onDiagnosticsOpen} />
        </div>
      </div>
    </div>
  );
}
