import { Dialog } from "@base-ui/react/dialog";
import { ManuscriptCredits } from "@sushichan044/kg-core";
import type { ManuscriptDiagnostic, NovelCompositionSettings } from "@sushichan044/kg-core";
import { ProofreadError, recommended } from "@sushichan044/kg-core/lint";
import {
  DiagnosticList,
  ManuscriptFailure,
  NovelViewer,
  useManuscript,
} from "@sushichan044/kg-viewer";
import type { NovelViewEvent, NovelViewHandle } from "@sushichan044/kg-viewer";
import { ExportDialog } from "@sushichan044/kg-viewer/export-dialog";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import DownloadIcon from "~icons/lucide/download";
import PreviewIcon from "~icons/lucide/eye";
import FilesIcon from "~icons/lucide/files";
import EditIcon from "~icons/lucide/pencil";
import SettingsIcon from "~icons/lucide/settings-2";
import CloseIcon from "~icons/lucide/x";

import { DiagnosticsButton } from "./components/DiagnosticsButton";
import { FileNameButton } from "./components/FileNameButton";
import { IconButton } from "./components/IconButton";
import { ManuscriptEditor } from "./components/ManuscriptEditor";
import type { ManuscriptEditorHandle } from "./components/ManuscriptEditor";
import { ManuscriptStats } from "./components/ManuscriptStats";
import { Modal } from "./components/Modal";
import { SaveNotice } from "./components/SaveNotice";
import { SaveStatus } from "./components/SaveStatus";
import { ViewerToolbar } from "./components/ViewerToolbar";
import { ZOOM, ZoomControls } from "./components/ZoomControls";
import type { Draft } from "./draft";
import type { FileEntry } from "./lib/api";
import { assertNever } from "./lib/assert-never";
import { loadPage, savePage } from "./lib/storage";
import type { ManuscriptNotation } from "./lib/storage";
import type { ManuscriptAction, ManuscriptState } from "./manuscript";
import { createManuscriptWorker } from "./manuscript-worker";

type SheetProps = Readonly<{
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}>;

function Sheet({ open, title, children, onClose }: SheetProps) {
  return (
    <Modal
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      title={title}
      className="mobile-sheet"
    >
      <header className="mobile-sheet__header">
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Close className="icon-button" aria-label={`${title}を閉じる`}>
          <CloseIcon aria-hidden="true" />
        </Dialog.Close>
      </header>
      <div className="mobile-sheet__body">{open ? children : null}</div>
    </Modal>
  );
}

function TypographyLoading() {
  return <p role="status">書体を読み込んでいます…</p>;
}

const NO_DIAGNOSTICS: readonly ManuscriptDiagnostic[] = [];

function FailurePanel({
  failure,
  onRetry,
}: Readonly<{ failure: ManuscriptFailure; onRetry: () => void }>) {
  switch (failure.stage) {
    case "typography": {
      return (
        <div role="alert">
          <p>書体を読み込めませんでした。</p>
          <button type="button" onClick={onRetry}>
            再試行
          </button>
        </div>
      );
    }
    case "worker": {
      return (
        <div className="preview__failure" role="alert">
          <strong>原稿を処理できませんでした</strong>
          <p>{ManuscriptFailure.describe(failure)}</p>
          <button type="button" onClick={onRetry}>
            再試行
          </button>
        </div>
      );
    }
    case "parse":
    case "compose": {
      return (
        <div className="preview__failure" role="alert">
          <strong>原稿を処理できませんでした</strong>
          <p>{ManuscriptFailure.describe(failure)}</p>
        </div>
      );
    }
    default: {
      return assertNever(failure);
    }
  }
}

type ManuscriptViewProps = Readonly<{
  file: FileEntry;
  draft: Draft;
  manuscript: ManuscriptState;
  composition: NovelCompositionSettings;
  credits: ManuscriptCredits;
  /**
   * 題名か著者名が枠に収まっているかが変わったときに呼ぶ
   */
  onCreditsOverflowChange: (overflows: boolean) => void;
  notation: ManuscriptNotation;
  pending: boolean;
  onPendingChange: (pending: boolean) => void;
  sidebarOpen: boolean;
  onSidebarToggle: () => void;
  onFilesOpen: () => void;
  onRename: () => void;
  onDiagnosticSelect: (id: string) => void;
  onPreferenceAction: (action: ManuscriptAction) => void;
  settings: ReactNode;
}>;

export function ManuscriptView({
  file,
  draft,
  manuscript,
  composition,
  credits,
  onCreditsOverflowChange,
  notation,
  pending,
  onPendingChange,
  sidebarOpen,
  onSidebarToggle,
  onFilesOpen,
  onRename,
  onDiagnosticSelect,
  onPreferenceAction,
  settings,
}: ManuscriptViewProps) {
  const { source, imports, save } = useSyncExternalStore(draft.subscribe, draft.getSnapshot);
  const proofreading = { rules: { ...recommended.rules, ...manuscript.preferences.rules } };
  const manuscriptState = useManuscript({
    source,
    notation,
    settings: ManuscriptCredits.place(composition, credits),
    proofreading,
    worker: createManuscriptWorker,
  });
  const { failure } = manuscriptState;
  // 原稿そのものの失敗は、直前の結果ではなく失敗を示す
  // 組版ワーカーや書体の失敗は、直前の結果があればビューアーを残す
  const sourceFailed = failure?.stage === "parse" || failure?.stage === "compose";
  const output = sourceFailed ? null : manuscriptState.output;
  const composed = output?.composed ?? null;
  const waiting = manuscriptState.pending || pending;
  const viewerShown = output !== null;
  const manuscriptPending = manuscriptState.pending;
  useEffect(() => {
    onPendingChange(manuscriptPending);
    return () => {
      onPendingChange(false);
    };
  }, [manuscriptPending, onPendingChange]);
  const creditsOverflow = composed?.layout.frames.some(({ overflows }) => overflows) === true;
  useEffect(() => {
    onCreditsOverflowChange(creditsOverflow);
    return () => {
      onCreditsOverflowChange(false);
    };
  }, [creditsOverflow, onCreditsOverflowChange]);
  const diagnostics = output?.diagnostics ?? NO_DIAGNOSTICS;
  const activeDiagnosticId = diagnostics.some(({ id }) => id === manuscript.activeDiagnosticId)
    ? manuscript.activeDiagnosticId
    : null;
  const [zoom, setZoom] = useState(manuscript.preferences.zoom);
  // 組版ワーカーや書体が失敗したあとに残る結果は、別のファイルや古い本文・設定のものなので出力しない
  const exportable = waiting || failure !== null ? null : output;
  // 書き出しダイアログを開いたときに見えていたページ 閉じているあいだは null
  const [exportPage, setExportPage] = useState<number | null>(null);
  const [diagnosticPanelOpen, setDiagnosticPanelOpen] = useState(false);
  const [settingsSheetOpen, setSettingsSheetOpen] = useState(false);
  const viewRef = useRef<NovelViewHandle>(null);
  const editorRef = useRef<ManuscriptEditorHandle>(null);
  const editorOpen = manuscript.preferences.editor;
  const fileStem = (file.path.split("/").at(-1) ?? file.path).replace(/\.[^.]+$/u, "");

  const openExport = () => {
    setExportPage(viewRef.current?.getVisiblePage() ?? loadPage(file.path));
  };

  // 依存の imports は、本文が読み込み直されたことを知るために入れている
  // workspace 全体に依存させると、SSE で一覧だけを取得し直したときにも表示位置が動く
  // viewerShown は、書体の再試行のあとでビューアーが現れたときにも位置を戻すために入れている
  useEffect(() => {
    viewRef.current?.scrollToPage(loadPage(file.path));
  }, [file.path, imports, viewerShown]);

  const onViewEvent = (event: NovelViewEvent) => {
    savePage(file.path, event.page);
  };

  const changeZoom = (value: number) => {
    setZoom(value);
    onPreferenceAction({ kind: "zoom.replace", zoom: value, fit: false });
  };

  const enableFit = () => {
    onPreferenceAction({
      kind: "zoom.replace",
      zoom: manuscript.preferences.zoom,
      fit: true,
    });
  };

  const toggleEditor = () => {
    onPreferenceAction({ kind: "editor-visibility.replace", editor: !editorOpen });
  };

  const selectInEditor = (diagnostic: ManuscriptDiagnostic) => {
    onDiagnosticSelect(diagnostic.id);
    if (editorOpen) editorRef.current?.selectDiagnostic(diagnostic.id);
  };

  const editable = save !== "read-only";

  const selectDiagnostic = (diagnostic: ManuscriptDiagnostic) => {
    selectInEditor(diagnostic);
    viewRef.current?.scrollToDiagnostic(diagnostic.id);
  };

  return (
    <>
      <ViewerToolbar
        className="desktop-viewer-toolbar"
        sidebarOpen={sidebarOpen}
        onSidebarToggle={onSidebarToggle}
        onFilesOpen={onFilesOpen}
        onRename={onRename}
        onExportOpen={openExport}
        exportable={exportable !== null}
        documentLabel={file.path}
        draft={draft}
        editorOpen={editorOpen}
        onEditorToggle={toggleEditor}
        composed={composed}
        diagnosticCount={diagnostics.length}
        zoom={zoom}
        fit={manuscript.preferences.fit}
        onZoomChange={changeZoom}
        onFitChange={enableFit}
        onDiagnosticsOpen={() => {
          setDiagnosticPanelOpen((open) => !open);
        }}
      />
      <header className="mobile-toolbar">
        <IconButton label="ファイル" onClick={onFilesOpen}>
          <FilesIcon aria-hidden="true" />
        </IconButton>
        <div className="mobile-document">
          <strong>
            <FileNameButton path={file.path} onClick={onRename}>
              {file.path.split("/").at(-1) ?? file.path}
            </FileNameButton>
          </strong>
          <small>
            {/* 幅が狭いので、見ている側に要るものだけを出す */}
            {editorOpen ? (
              <SaveStatus draft={draft} />
            ) : composed === null ? null : (
              <ManuscriptStats {...composed.layout.stats} />
            )}
          </small>
        </div>
        <IconButton label={editorOpen ? "プレビューを表示" : "本文を編集"} onClick={toggleEditor}>
          {editorOpen ? <PreviewIcon aria-hidden="true" /> : <EditIcon aria-hidden="true" />}
        </IconButton>
        <IconButton label="書き出し" disabled={exportable === null} onClick={openExport}>
          <DownloadIcon aria-hidden="true" />
        </IconButton>
        <DiagnosticsButton
          count={diagnostics.length}
          onClick={() => {
            setDiagnosticPanelOpen((open) => !open);
          }}
        />
        <IconButton
          label="設定"
          onClick={() => {
            setSettingsSheetOpen(true);
          }}
        >
          <SettingsIcon aria-hidden="true" />
        </IconButton>
      </header>
      <SaveNotice draft={draft} />
      {failure !== null && output !== null ? (
        <div className="preview__notice" role="alert">
          <span>{ManuscriptFailure.describe(failure)}</span>
          <button type="button" onClick={manuscriptState.retry}>
            再試行
          </button>
        </div>
      ) : null}
      <div className="panes" data-editor={editorOpen ? "open" : "closed"}>
        <section className="pane-editor" aria-label="編集">
          <ManuscriptEditor
            key={file.id}
            ref={editorRef}
            draft={draft}
            results={manuscriptState.results}
            notation={notation}
            editable={editable}
            onCaretChange={(caret) => {
              viewRef.current?.scrollToSource(caret);
            }}
          />
        </section>
        <section className="pane-preview" aria-label="プレビュー">
          {output !== null ? (
            <NovelViewer
              ref={viewRef}
              composed={output.composed}
              typography={output.typography}
              diagnostics={diagnostics}
              activeDiagnosticId={activeDiagnosticId}
              // step は合わせる倍率の刻み。ボタンの刻みを渡すと、紙が必要以上に小さくなる
              zoom={{ value: zoom, min: ZOOM.min, max: ZOOM.max, step: 1, onChange: setZoom }}
              fit={manuscript.preferences.fit}
              spread={manuscript.preferences.spread}
              startPageSide={manuscript.preferences.startPageSide}
              showPageNumber={manuscript.preferences.showPageNumber}
              startPageNumber={manuscript.preferences.startPageNumber}
              showGrid={manuscript.preferences.showGrid}
              onViewEvent={onViewEvent}
              onDiagnosticSelect={selectInEditor}
            />
          ) : failure === null ? (
            <TypographyLoading />
          ) : (
            <FailurePanel failure={failure} onRetry={manuscriptState.retry} />
          )}
        </section>
        {diagnosticPanelOpen ? (
          <aside className="diagnostic-panel" aria-label="指摘">
            <header>
              <h2>指摘</h2>
              <IconButton
                label="指摘を閉じる"
                onClick={() => {
                  setDiagnosticPanelOpen(false);
                }}
              >
                <CloseIcon aria-hidden="true" />
              </IconButton>
            </header>
            {output?.proofreadFailure != null ? (
              <p role="alert" className="diagnostic-panel__failure">
                校正できませんでした: {ProofreadError.describe(output.proofreadFailure)}
              </p>
            ) : null}
            {diagnostics.length === 0 && output?.proofreadFailure === null ? (
              <p>指摘はありません</p>
            ) : null}
            <div data-stale={manuscriptState.pending ? "" : undefined}>
              <DiagnosticList
                diagnostics={diagnostics}
                activeDiagnosticId={activeDiagnosticId}
                onSelect={selectDiagnostic}
                {...(editable
                  ? {
                      onFix: ({ id }) => {
                        editorRef.current?.fixDiagnostic(id);
                      },
                      onFixAll: () => {
                        editorRef.current?.fixAllDiagnostics();
                      },
                    }
                  : {})}
              />
            </div>
          </aside>
        ) : null}
      </div>

      <ExportDialog
        open={exportPage !== null}
        onOpenChange={(open) => {
          if (!open) setExportPage(null);
        }}
        output={exportable}
        page={exportPage ?? 0}
        settings={{
          format: manuscript.preferences.exportFormat,
          bleedMm: manuscript.preferences.bleedMm,
        }}
        onSettingsChange={(exportSettings) => {
          onPreferenceAction({ kind: "export-settings.replace", settings: exportSettings });
        }}
        title={credits.title.trim() === "" ? fileStem : credits.title.trim()}
        fileName={() => fileStem}
        startPageSide={manuscript.preferences.startPageSide}
        showPageNumber={manuscript.preferences.showPageNumber}
        startPageNumber={manuscript.preferences.startPageNumber}
      />

      <Sheet
        open={settingsSheetOpen}
        title="設定"
        onClose={() => {
          setSettingsSheetOpen(false);
        }}
      >
        <ZoomControls
          className="mobile-zoom"
          zoom={zoom}
          fit={manuscript.preferences.fit}
          onZoomChange={changeZoom}
          onFitChange={enableFit}
        />
        {settings}
      </Sheet>
    </>
  );
}
