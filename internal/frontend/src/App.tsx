import { ManuscriptCredits } from "@sushichan044/kg-core";
import { CreditFields, ProofreadingRules } from "@sushichan044/kg-viewer";
import { startTransition, useDeferredValue, useReducer, useState } from "react";
import {
  useActionData,
  useLoaderData,
  useNavigate,
  useNavigation,
  useRevalidator,
  useSearchParams,
  useSubmit,
} from "react-router";

import { FileNameDialog } from "./components/FileNameDialog";
import { FileSwitcher } from "./components/FileSwitcher";
import { SettingsPanel } from "./components/SettingsPanel";
import { Sidebar } from "./components/Sidebar";
import type { FileEntry } from "./lib/api";
import { nextEpisodeName } from "./lib/next-episode";
import {
  loadCredits,
  loadManuscriptPreferences,
  saveCredits,
  saveManuscriptPreferences,
} from "./lib/storage";
import { manuscriptReducer } from "./manuscript";
import type { ManuscriptAction, ManuscriptState } from "./manuscript";
import { ManuscriptView } from "./ManuscriptView";
import { FILE_QUERY_PARAM, searchWithFile } from "./workspace";
import type { CatalogRefusal, CatalogRequest, Workspace } from "./workspace";

function initialManuscriptState(): ManuscriptState {
  return {
    preferences: loadManuscriptPreferences(),
    activeDiagnosticId: null,
  };
}

const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

type NameDialog = Readonly<{
  kind: CatalogRequest["kind"];
  initialName: string;
  // 開いたときの原稿 作成か改名が終わると別の原稿に移るので、そのとき閉じる
  fileId: string | null;
  // 開く前に断られた理由 前に開いたときのものを見せないために使う
  previousRefusal: CatalogRefusal | undefined;
}>;

type FileCredits = Readonly<{ fileId: string | null; value: ManuscriptCredits }>;

function creditsOf(file: FileEntry | null): FileCredits {
  return file === null
    ? { fileId: null, value: ManuscriptCredits.none }
    : { fileId: file.id, value: loadCredits(file.id) };
}

export function App() {
  const workspace = useLoaderData<Workspace>();
  const navigation = useNavigation();
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const [searchParams] = useSearchParams();
  const highlightedPath =
    navigation.location === undefined
      ? (workspace.document?.file.path ?? null)
      : new URLSearchParams(navigation.location.search).get(FILE_QUERY_PARAM);
  const [manuscriptPending, setManuscriptPending] = useState(false);
  const [manuscript, dispatch] = useReducer(manuscriptReducer, undefined, initialManuscriptState);
  // 書体と組版結果は同じ遅延値から作る
  // 片方だけ新しい設定になると、NovelViewer は書体と組版設定の食い違いとしてエラーを表示する
  const composition = useDeferredValue(manuscript.preferences.composition);
  const notation = useDeferredValue(manuscript.preferences.notation);
  // SSE による再検証では navigation は idle のままなので、表示中の原稿は古い扱いにならない
  const pending =
    navigation.state === "loading" ||
    composition !== manuscript.preferences.composition ||
    notation !== manuscript.preferences.notation ||
    manuscriptPending;
  const [preferenceStatus, setPreferenceStatus] = useState("");
  const status = workspace.status !== "" ? workspace.status : preferenceStatus;
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [fileSwitcherOpen, setFileSwitcherOpen] = useState(false);
  const submit = useSubmit();
  const refusal = useActionData<CatalogRefusal>();
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const currentFile = workspace.document?.file ?? null;
  if (nameDialog !== null && nameDialog.fileId !== (currentFile?.id ?? null)) setNameDialog(null);
  const [credits, setCredits] = useState(() => creditsOf(currentFile));
  if (credits.fileId !== (currentFile?.id ?? null)) setCredits(creditsOf(currentFile));
  const [creditsOverflow, setCreditsOverflow] = useState(false);

  const commitPreferenceAction = (action: ManuscriptAction) => {
    const next = manuscriptReducer(manuscript, action);
    dispatch(action);
    if (!saveManuscriptPreferences(next.preferences))
      setPreferenceStatus("設定を保存できませんでした");
  };

  const clearDiagnostic = () => {
    dispatch({ kind: "diagnostic.select", id: null });
  };

  const selectFile = (path: string) => {
    clearDiagnostic();
    // Transition が移動の完了まで続くよう、navigate の Promise を返す
    startTransition(() =>
      navigate({ search: searchWithFile(searchParams, path) }, { replace: true }),
    );
  };

  const changeCatalog = (request: CatalogRequest) => {
    // 今の検索パラメーターを action に渡し、作ったファイルに移るときに引き継ぐ
    void submit(request, {
      method: "post",
      encType: "application/json",
      action: `?index&${searchParams.toString()}`,
      replace: true,
    });
  };

  const openNameDialog = (kind: NameDialog["kind"], initialName: string) => {
    setFileSwitcherOpen(false);
    setNameDialog({
      kind,
      initialName,
      fileId: currentFile?.id ?? null,
      previousRefusal: refusal,
    });
  };

  const startCreate = () => {
    const folder = currentFile === null ? null : folderOf(currentFile.path);
    const siblings = workspace.files
      .filter(({ path }) => folder === null || folderOf(path) === folder)
      .map(({ path }) => nameOf(path));
    openNameDialog(
      "create",
      nextEpisodeName(siblings, currentFile === null ? null : nameOf(currentFile.path)),
    );
  };

  const startRename = () => {
    if (currentFile !== null)
      openNameDialog("rename", nameOf(currentFile.path).replace(/\.txt$/iu, ""));
  };

  const submitName = (name: string) => {
    if (nameDialog === null) return;
    if (nameDialog.kind === "rename") {
      if (currentFile === null || name === nameDialog.initialName) {
        setNameDialog(null);
        return;
      }
      changeCatalog({ kind: "rename", name, id: currentFile.id });
      return;
    }
    clearDiagnostic();
    // 編集を隠していても、作ったらすぐ書けるようにする
    if (!manuscript.preferences.editor)
      commitPreferenceAction({ kind: "editor-visibility.replace", editor: true });
    changeCatalog({ kind: "create", name, beside: currentFile?.id ?? null });
  };

  const settings = (
    <>
      <SettingsPanel
        onSpreadChange={(spread) => {
          commitPreferenceAction({ kind: "spread.replace", spread });
        }}
        onStartPageSideChange={(startPageSide) => {
          commitPreferenceAction({ kind: "start-page-side.replace", startPageSide });
        }}
        onPageNumberChange={(showPageNumber) => {
          commitPreferenceAction({ kind: "page-number-visibility.replace", showPageNumber });
        }}
        onStartPageNumberChange={(startPageNumber) => {
          commitPreferenceAction({ kind: "start-page-number.replace", startPageNumber });
        }}
        notation={manuscript.preferences.notation}
        composition={manuscript.preferences.composition}
        spacing={manuscript.preferences.spacing}
        spread={manuscript.preferences.spread}
        startPageSide={manuscript.preferences.startPageSide}
        showPageNumber={manuscript.preferences.showPageNumber}
        startPageNumber={manuscript.preferences.startPageNumber}
        showGrid={manuscript.preferences.showGrid}
        status={status}
        onNotationChange={(notation) => {
          commitPreferenceAction({ kind: "notation.replace", notation });
        }}
        onLayoutChange={(layout) => {
          commitPreferenceAction({ kind: "layout.replace", layout });
        }}
        onGridChange={(showGrid) => {
          commitPreferenceAction({ kind: "grid-visibility.replace", showGrid });
        }}
      />
      {currentFile === null ? null : (
        <details className="settings-section">
          <summary>タイトルと著者</summary>
          <CreditFields
            credits={credits.value}
            overflows={creditsOverflow}
            onChange={(value) => {
              setCredits({ fileId: currentFile.id, value });
              if (!saveCredits(currentFile.id, value))
                setPreferenceStatus("設定を保存できませんでした");
            }}
          />
        </details>
      )}
      <details className="settings-section">
        <summary>校正のルール</summary>
        <ProofreadingRules
          rules={manuscript.preferences.rules}
          onChange={(rules) => {
            commitPreferenceAction({ kind: "rules.replace", rules });
          }}
        />
      </details>
    </>
  );

  return (
    <>
      <div className="app" data-sidebar={sidebarOpen ? "open" : "closed"}>
        <a className="skip-link visually-hidden" href="#preview">
          原稿へスキップ
        </a>
        <Sidebar
          files={workspace.files}
          selectedPath={highlightedPath}
          onSelect={clearDiagnostic}
          onCreate={startCreate}
        >
          {settings}
        </Sidebar>

        <main
          id="preview"
          className="preview"
          tabIndex={-1}
          aria-label="原稿"
          aria-busy={pending}
          data-pending={pending ? "" : undefined}
        >
          {workspace.document === null ? (
            <div className="workspace-empty">
              <p>このフォルダーには .txt の原稿がありません</p>
              <button type="button" className="primary-button" onClick={startCreate}>
                原稿を作成
              </button>
            </div>
          ) : workspace.document.kind === "failed" ? (
            <div className="preview__failure preview__failure--content" role="alert">
              <p>本文を取得できませんでした</p>
              <button
                type="button"
                onClick={() => {
                  startTransition(() => revalidator.revalidate());
                }}
              >
                再読み込み
              </button>{" "}
              <button
                type="button"
                onClick={() => {
                  setFileSwitcherOpen(true);
                }}
              >
                ファイルを選ぶ
              </button>
            </div>
          ) : (
            <ManuscriptView
              file={workspace.document.file}
              draft={workspace.document.draft}
              manuscript={manuscript}
              composition={composition}
              credits={credits.value}
              onCreditsOverflowChange={setCreditsOverflow}
              notation={notation}
              pending={pending}
              onPendingChange={setManuscriptPending}
              sidebarOpen={sidebarOpen}
              onSidebarToggle={() => {
                setSidebarOpen((open) => !open);
              }}
              onFilesOpen={() => {
                setFileSwitcherOpen(true);
              }}
              onRename={startRename}
              onDiagnosticSelect={(id) => {
                dispatch({ kind: "diagnostic.select", id });
              }}
              onPreferenceAction={commitPreferenceAction}
              settings={settings}
            />
          )}
        </main>

        <FileSwitcher
          open={fileSwitcherOpen}
          onOpenChange={setFileSwitcherOpen}
          files={workspace.files}
          onSelect={selectFile}
          onCreate={startCreate}
        />
        <FileNameDialog
          open={nameDialog !== null}
          title={nameDialog?.kind === "rename" ? "名前を変更" : "新しい原稿"}
          submitLabel={nameDialog?.kind === "rename" ? "名前を変更" : "原稿を作成"}
          initialName={nameDialog?.initialName ?? ""}
          error={
            nameDialog !== null && refusal !== undefined && refusal !== nameDialog.previousRefusal
              ? refusal.reason
              : null
          }
          pending={navigation.state !== "idle"}
          onSubmit={submitName}
          onClose={() => {
            setNameDialog(null);
          }}
        />
      </div>
    </>
  );
}
