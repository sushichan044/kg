import type { NovelComposedManuscript } from "@sushichan044/kg-core";
import DownloadIcon from "~icons/lucide/download";
import PdfIcon from "~icons/lucide/file-text";
import PanelLeftIcon from "~icons/lucide/panel-left";
import EditIcon from "~icons/lucide/pencil";
import SearchIcon from "~icons/lucide/search";

import type { Draft } from "../draft";
import type { ManuscriptPreferences } from "../lib/storage";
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
    onExport: (output: "image" | "pdf") => void;
    imageFormat: ManuscriptPreferences["imageFormat"];
    exporting: boolean;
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
  onExport,
  imageFormat,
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
          <IconButton
            label={`${imageFormat.toUpperCase()}をZIPで書き出す`}
            disabled={composed === null || exporting}
            onClick={() => {
              onExport("image");
            }}
          >
            <DownloadIcon aria-hidden="true" />
          </IconButton>
          <IconButton
            label="印刷用のPDFを書き出す"
            disabled={composed === null || exporting}
            onClick={() => {
              onExport("pdf");
            }}
          >
            <PdfIcon aria-hidden="true" />
          </IconButton>
          <DiagnosticsButton count={diagnosticCount} onClick={onDiagnosticsOpen} />
        </div>
      </div>
    </div>
  );
}
