import { Dialog } from "@base-ui/react/dialog";
import { kakuyomuParser, pixivParser } from "@sushichan044/kg-core";
import type { ManuscriptDiagnostic, NovelCompositionSettings } from "@sushichan044/kg-core";
import { fixManuscript, ProofreadError, recommended } from "@sushichan044/kg-core/lint";
import {
  DiagnosticList,
  ManuscriptFailure,
  NovelViewer,
  useManuscript,
} from "@sushichan044/kg-viewer";
import type { NovelViewEvent, NovelViewHandle } from "@sushichan044/kg-viewer";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import DownloadIcon from "~icons/lucide/download";
import PreviewIcon from "~icons/lucide/eye";
import FilesIcon from "~icons/lucide/files";
import DiagnosticsIcon from "~icons/lucide/message-square-warning";
import EditIcon from "~icons/lucide/pencil";
import SettingsIcon from "~icons/lucide/settings-2";
import CloseIcon from "~icons/lucide/x";

import { FileNameButton } from "./components/FileNameButton";
import { IconButton } from "./components/IconButton";
import { ManuscriptEditor } from "./components/ManuscriptEditor";
import type { ManuscriptEditorHandle } from "./components/ManuscriptEditor";
import { Modal } from "./components/Modal";
import { SaveNotice } from "./components/SaveNotice";
import { SaveStatus } from "./components/SaveStatus";
import { ViewerToolbar } from "./components/ViewerToolbar";
import { ZOOM, ZoomControls } from "./components/ZoomControls";
import type { Draft } from "./draft";
import { usePageExport } from "./hooks/use-page-export";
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
        <Dialog.Close aria-label={`${title}を閉じる`}>閉じる</Dialog.Close>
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
    settings: composition,
    proofreading,
    worker: createManuscriptWorker,
  });
  const { failure } = manuscriptState;
  // 原稿そのものの失敗は、直前の結果ではなく失敗を示す
  // 組版ワーカーや書体の失敗は、直前の結果があればビューアーを残す
  const sourceFailed = failure?.stage === "parse" || failure?.stage === "compose";
  const output = sourceFailed ? null : manuscriptState.output;
  const composed = output?.composed ?? null;
  const typography = output?.typography;
  const waiting = manuscriptState.pending || pending;
  const viewerShown = output !== null;
  const manuscriptPending = manuscriptState.pending;
  useEffect(() => {
    onPendingChange(manuscriptPending);
    return () => {
      onPendingChange(false);
    };
  }, [manuscriptPending, onPendingChange]);
  const diagnostics = output?.diagnostics ?? NO_DIAGNOSTICS;
  const activeDiagnosticId = diagnostics.some(({ id }) => id === manuscript.activeDiagnosticId)
    ? manuscript.activeDiagnosticId
    : null;
  const [zoom, setZoom] = useState(manuscript.preferences.zoom);
  const pageExport = usePageExport();
  // 組版ワーカーや書体が失敗したあとに残る結果は、別のファイルや古い本文・設定のものなので出力しない
  const exportBlocked =
    pageExport.exporting ||
    waiting ||
    failure !== null ||
    composed === null ||
    typography === undefined;
  const [diagnosticPanelOpen, setDiagnosticPanelOpen] = useState(false);
  const [settingsSheetOpen, setSettingsSheetOpen] = useState(false);
  const viewRef = useRef<NovelViewHandle>(null);
  const editorRef = useRef<ManuscriptEditorHandle>(null);
  const editorOpen = manuscript.preferences.editor;

  const startExport = (kind: "image" | "pdf") => {
    if (exportBlocked) return;
    pageExport.start({
      composed,
      typography,
      startPageSide: manuscript.preferences.startPageSide,
      showPageNumber: manuscript.preferences.showPageNumber,
      startPageNumber: manuscript.preferences.startPageNumber,
      filename: file.path.split("/").at(-1) ?? "pages",
      output:
        kind === "pdf"
          ? { kind, bleedMm: manuscript.preferences.bleedMm }
          : { kind, format: manuscript.preferences.imageFormat },
    });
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
  const fixableCount = diagnostics.filter(({ fix }) => fix !== undefined).length;

  const fixAll = () => {
    const parser = notation === "pixiv" ? pixivParser : kakuyomuParser;
    const fixed = fixManuscript(draft.source, proofreading, { parser });
    if (fixed.ok) editorRef.current?.replaceSource(fixed.value.source);
  };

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
        onExport={startExport}
        imageFormat={manuscript.preferences.imageFormat}
        exporting={exportBlocked}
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
              `${composed.layout.stats.chars}字・${composed.layout.stats.pages}ページ`
            )}
          </small>
        </div>
        <IconButton label={editorOpen ? "プレビューを表示" : "本文を編集"} onClick={toggleEditor}>
          {editorOpen ? <PreviewIcon aria-hidden="true" /> : <EditIcon aria-hidden="true" />}
        </IconButton>
        <IconButton
          label={`${manuscript.preferences.imageFormat.toUpperCase()}をZIPで出力`}
          disabled={exportBlocked}
          onClick={() => {
            startExport("image");
          }}
        >
          <DownloadIcon aria-hidden="true" />
        </IconButton>
        <IconButton
          label={`診断 ${diagnostics.length}件`}
          className="diagnostics-trigger"
          onClick={() => {
            setDiagnosticPanelOpen((open) => !open);
          }}
        >
          <DiagnosticsIcon aria-hidden="true" /> <span>{diagnostics.length}</span>
        </IconButton>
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
      {pageExport.error !== "" ? <p role="alert">{pageExport.error}</p> : null}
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
          <aside className="diagnostic-panel" aria-label="診断">
            <header>
              <h2>診断</h2>
              <IconButton
                label="診断を閉じる"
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
            {editable && fixableCount > 0 ? (
              <button type="button" className="diagnostic-panel__fix-all" onClick={fixAll}>
                {fixableCount}件をまとめて直す
              </button>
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
                    }
                  : {})}
              />
            </div>
          </aside>
        ) : null}
      </div>

      <Sheet
        open={settingsSheetOpen}
        title="表示設定"
        onClose={() => {
          setSettingsSheetOpen(false);
        }}
      >
        {composed === null ? null : (
          <p className="mobile-summary">
            {composed.layout.stats.chars}字・{composed.layout.stats.pages}ページ
          </p>
        )}
        <ZoomControls
          className="mobile-zoom"
          zoom={zoom}
          fit={manuscript.preferences.fit}
          onZoomChange={changeZoom}
          onFitChange={enableFit}
        />
        {/* 幅が狭いツールバーには入らないので、塗り足しの設定と同じところに置く */}
        <button
          type="button"
          className="mobile-export"
          disabled={exportBlocked}
          onClick={() => {
            setSettingsSheetOpen(false);
            startExport("pdf");
          }}
        >
          印刷用のPDFを出力
        </button>
        {settings}
      </Sheet>
    </>
  );
}
