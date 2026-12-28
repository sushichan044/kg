import { startTransition, useEffect } from "react";
import { createBrowserRouter, Outlet, useRevalidator, useRouteLoaderData } from "react-router";

import { App } from "./App";
import { Drafts } from "./draft";
import { useServerEvents } from "./hooks/useServerEvents";
import { changeWorkspace, loadWorkspace, WORKSPACE_ROUTE_ID } from "./workspace";
import type { Workspace } from "./workspace";

// 一覧の取得に失敗すると、子のルートは App の代わりに ErrorBoundary を描画する
// そのあいだも一覧の変更で読み直して復帰できるよう、購読は子ではなく親に置く
function WorkspaceEvents({ drafts }: Readonly<{ drafts: Drafts }>) {
  const revalidator = useRevalidator();
  const selectedId = useRouteLoaderData<Workspace>(WORKSPACE_ROUTE_ID)?.document?.file.id;

  useServerEvents({
    onCatalogChanged: () => {
      startTransition(() => revalidator.revalidate());
    },
    onFileChanged: (id) => {
      if (id === selectedId) startTransition(() => revalidator.revalidate());
    },
    // 再読み込みすると、バイナリーを再ビルドしたときに画面も新しくなる
    // 保存できない編集があれば、失わないよう再読み込みしない
    onServerReplaced: () => {
      void drafts.flush().then(() => {
        if (!drafts.hasUnsavedEdit) window.location.reload();
      });
    },
  });

  useEffect(() => {
    const saveWhenHidden = () => {
      if (document.visibilityState === "hidden") void drafts.flush();
    };
    const warnUnsavedEdit = (event: BeforeUnloadEvent) => {
      if (drafts.hasUnsavedEdit) event.preventDefault();
    };
    // 自動で保存されるが、癖で押したときにブラウザーの保存画面を出さない
    const saveOnShortcut = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "s" || !(event.metaKey || event.ctrlKey) || event.altKey)
        return;
      event.preventDefault();
      void drafts.flush();
    };
    window.addEventListener("keydown", saveOnShortcut);
    document.addEventListener("visibilitychange", saveWhenHidden);
    window.addEventListener("beforeunload", warnUnsavedEdit);
    return () => {
      window.removeEventListener("keydown", saveOnShortcut);
      document.removeEventListener("visibilitychange", saveWhenHidden);
      window.removeEventListener("beforeunload", warnUnsavedEdit);
    };
  }, [drafts]);

  return <Outlet />;
}

function WorkspaceLoading() {
  return (
    <div className="workspace-status">
      <p className="preview__loading">読み込み中…</p>
    </div>
  );
}

function WorkspaceError() {
  const revalidator = useRevalidator();
  return (
    <div className="workspace-status">
      <div className="preview__failure" role="alert">
        <p>ファイル一覧を取得できませんでした</p>
        <button
          type="button"
          onClick={() => {
            startTransition(() => revalidator.revalidate());
          }}
        >
          再読み込み
        </button>
      </div>
    </div>
  );
}

export function createAppRouter() {
  const drafts = new Drafts();
  return createBrowserRouter([
    {
      path: "/",
      element: <WorkspaceEvents drafts={drafts} />,
      children: [
        {
          id: WORKSPACE_ROUTE_ID,
          index: true,
          loader: ({ request }) => loadWorkspace(request, drafts),
          action: ({ request }) => changeWorkspace(request, drafts),
          Component: App,
          HydrateFallback: WorkspaceLoading,
          ErrorBoundary: WorkspaceError,
        },
      ],
    },
  ]);
}
