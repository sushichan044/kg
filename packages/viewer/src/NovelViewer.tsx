import {
  composeManuscript,
  FontPreset,
  NovelCompositionSettings,
  novelComposer,
  parseManuscript,
} from "@sushichan044/kg-core";
import type { ManuscriptDiagnostic, NovelComposedManuscript } from "@sushichan044/kg-core";
import {
  Suspense,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Ref } from "react";

import { joinClassNames } from "./class-names";
import { fitZoom } from "./fit-zoom";
import { NovelPage } from "./NovelPage";
import { pageDiagnostics, usePageContents } from "./page-content";
import { pageSideAt, pageStyle } from "./page-style";
import { copyManuscriptText } from "./selection-text";
import { locateSource } from "./source-point";
import type { PagePoint, SourcePosition } from "./source-point";
import type { ReadyTypography, RenderTypography } from "./typography";
import { TypographyContext, TypographyProvider } from "./TypographyProvider";
import { TypographyLoading, TypographyStatus } from "./TypographyStatus";
import { useTypography } from "./use-typography";

const NO_DIAGNOSTICS: readonly ManuscriptDiagnostic[] = [];
const DEFAULT_ZOOM = { value: 100, min: 1, max: Number.MAX_SAFE_INTEGER, step: 1 } satisfies Omit<
  NovelViewerZoom,
  "onChange"
>;

export type NovelViewerProps = Readonly<{
  /**
   * 組版結果 まだ無いときは null を渡すと、白いページを 1 枚表示する
   */
  composed: NovelComposedManuscript | null;
  /**
   * 白いページの判型と余白を決める組版設定 省略すると既定の設定を使う
   */
  settings?: NovelCompositionSettings;
  /**
   * 組版に使った書体 省略すると書体を読み込み、その実測値で組版し直す
   */
  typography?: RenderTypography;
  diagnostics?: readonly ManuscriptDiagnostic[];
  /**
   * 選択中の診断 変わるとその位置までスクロールする
   */
  activeDiagnosticId?: string | null;
  /**
   * 拡大率をアプリ側で持つときに渡す
   */
  zoom?: NovelViewerZoom;
  /**
   * ページ全体が収まる拡大率に合わせ続ける
   */
  fit?: boolean;
  /**
   * 原稿用紙のような罫線を描く 既定は `true`
   */
  showGrid?: boolean;
  /**
   * 見開きで並べる
   */
  spread?: boolean;
  /**
   * 1 ページ目を置く側 既定は `"right"`
   */
  startPageSide?: "left" | "right";
  /**
   * ノンブルを描く 既定は `true`
   */
  showPageNumber?: boolean;
  /**
   * 1 ページ目のノンブル 既定は `1`
   */
  startPageNumber?: number;
  ariaLabel?: string;
  /**
   * ルート要素 `.kgv-viewer` に足すクラス
   */
  className?: string;
  onViewEvent?: (event: NovelViewEvent) => void;
  onDiagnosticSelect?: (diagnostic: ManuscriptDiagnostic) => void;
  ref?: Ref<NovelViewHandle>;
}>;

type ComposedNovelViewerProps = Omit<NovelViewerProps, "composed" | "settings"> &
  Readonly<{ composed: NovelComposedManuscript }>;

export type NovelViewerZoom = Readonly<{
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}>;

export type NovelViewEvent = Readonly<{ kind: "visible-page.change"; page: number }>;

export type NovelViewHandle = Readonly<{
  scrollToPage: (index: number) => void;
  scrollToDiagnostic: (id: string) => void;
  /**
   * 原稿の位置が見えるように動かす すでに見えていれば動かさない
   * 組版結果がまだ別の本文のものなら、その本文の結果が届くのを待って動かす
   */
  scrollToSource: (position: SourcePosition) => void;
  getVisiblePage: () => number;
}>;

function diagnosticKey(pageIndex: number, id: string): string {
  return `${pageIndex}:${id}`;
}

type ReadingPosition = Readonly<{
  pageIndex: number;
  pageHeight: number;
  /**
   * ページの上端から、画面の上端までの距離
   */
  offset: number;
}>;

function measureReadingPosition(
  viewport: HTMLElement | null,
  pages: ReadonlyMap<number, HTMLElement>,
): ReadingPosition | null {
  if (viewport === null) return null;
  const { top } = viewport.getBoundingClientRect();
  for (let pageIndex = 0; pageIndex < pages.size; pageIndex += 1) {
    const page = pages.get(pageIndex)?.getBoundingClientRect();
    if (page !== undefined && page.bottom > top)
      return { pageIndex, pageHeight: page.height, offset: top - page.top };
  }
  return null;
}

/**
 * ページの中の位置が見えるように動かし、縦に動かしたかどうかを返す
 */
function revealPoint(
  viewport: HTMLElement,
  pageElement: HTMLElement,
  { xMm, yMm }: PagePoint,
  paperWidthMm: number,
): boolean {
  const view = viewport.getBoundingClientRect();
  const page = pageElement.getBoundingClientRect();
  const scale = page.width / paperWidthMm;
  const x = page.left + xMm * scale;
  const y = page.top + yMm * scale;
  if (x < view.left || x > view.right) viewport.scrollLeft += x - (view.left + view.width / 2);
  if (y >= view.top && y <= view.bottom) return false;
  // ページが収まるなら、カーソルが進むたびに動かなくて済むよう、ページごと見せる
  const target = page.height <= view.height ? page.top + page.height / 2 : y;
  viewport.scrollTop += target - (view.top + view.height / 2);
  return true;
}

function NovelViewerRenderer({
  ref,
  composed,
  typography,
  diagnostics = NO_DIAGNOSTICS,
  activeDiagnosticId = null,
  zoom,
  fit = false,
  showGrid = true,
  spread = false,
  startPageSide = "right",
  showPageNumber = true,
  startPageNumber = 1,
  ariaLabel = "小説プレビュー",
  className,
  onViewEvent,
  onDiagnosticSelect,
  blank = false,
}: ComposedNovelViewerProps & Readonly<{ blank?: boolean }>) {
  const { pages, geometry } = composed.layout;
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef(new Map<number, HTMLElement>());
  // 描き直しを待つページには前の診断が残り、同じ診断の要素が 2 つのページにあることがある
  const diagnosticRefs = useRef(new Map<string, HTMLElement>());
  const pendingDiagnosticRef = useRef<string | null>(null);
  const pendingSourceRef = useRef<SourcePosition | null>(null);
  const [diagnosticRequests, setDiagnosticRequests] = useState(0);
  const visiblePageRef = useRef(0);
  const readingPositionRef = useRef<ReadingPosition | null>(null);
  const [visiblePage, setVisiblePage] = useState(0);
  const [uncontrolledZoom, setUncontrolledZoom] = useState(DEFAULT_ZOOM.value);
  const { max, min, step } = zoom ?? DEFAULT_ZOOM;
  const value = zoom?.value ?? uncontrolledZoom;
  const onChange = zoom?.onChange ?? setUncontrolledZoom;
  const selectedFont = FontPreset.of(composed.settings.appearance.fontPreset);
  const usesTypography = typography !== undefined;
  const fontFamily = usesTypography ? typography.fontFamily : selectedFont.family;
  const onFitChange = useEffectEvent((percent: number) => {
    onChange(percent);
  });
  const emitViewEvent = useEffectEvent((event: NovelViewEvent) => {
    onViewEvent?.(event);
  });

  const contents = usePageContents(composed.layout, diagnostics, visiblePage);
  // 利用者が毎回新しい関数を渡しても、すべてのページを描き直さない
  const latestSelect = useRef(onDiagnosticSelect);
  useEffect(() => {
    latestSelect.current = onDiagnosticSelect;
  }, [onDiagnosticSelect]);
  const [handleDiagnosticSelect] = useState(() => (diagnostic: ManuscriptDiagnostic) => {
    latestSelect.current?.(diagnostic);
  });

  // まだ描いていないページの診断へは、そのページを先に描かせてから移動する
  const showDiagnostic = useEffectEvent((id: string) => {
    pendingDiagnosticRef.current = null;
    const target = diagnostics.find((diagnostic) => diagnostic.id === id);
    if (target === undefined) return;
    const page = pages.findIndex((candidate) => pageDiagnostics(candidate, [target]).length > 0);
    const element = diagnosticRefs.current.get(diagnosticKey(page, id));
    if (element !== undefined) {
      element.scrollIntoView({ block: "center", inline: "center" });
      return;
    }
    // 描いてあっても帯が無い診断は、待っても現れない
    if (page === -1 || contents[page]?.content?.diagnostics === diagnostics) return;
    pendingDiagnosticRef.current = id;
    setVisiblePage(page);
  });

  // 編集した本文の組版結果は遅れて届くので、届くまで移動先を残しておく
  const showPendingSource = useCallback(() => {
    if (viewportRef.current === null || pendingSourceRef.current === null) return;
    const point = locateSource(composed, pendingSourceRef.current, (index) =>
      pageSideAt(index, startPageSide),
    );
    if (point === null) return;
    pendingSourceRef.current = null;
    const page = pageRefs.current.get(point.pageIndex);
    if (page === undefined) return;
    if (revealPoint(viewportRef.current, page, point, composed.layout.geometry.paperWidthMm)) {
      visiblePageRef.current = point.pageIndex;
      setVisiblePage(point.pageIndex);
    }
  }, [composed, startPageSide]);

  useImperativeHandle(
    ref,
    () => ({
      scrollToPage: (index: number) => {
        const target = Math.min(Math.max(Math.trunc(index), 0), pages.length - 1);
        visiblePageRef.current = target;
        setVisiblePage(target);
        pageRefs.current.get(target)?.scrollIntoView({ block: "start" });
        readingPositionRef.current = measureReadingPosition(viewportRef.current, pageRefs.current);
      },
      scrollToDiagnostic: (id: string) => {
        pendingDiagnosticRef.current = id;
        setDiagnosticRequests((count) => count + 1);
      },
      scrollToSource: (position: SourcePosition) => {
        pendingSourceRef.current = position;
        showPendingSource();
      },
      getVisiblePage: () => visiblePageRef.current,
    }),
    [pages.length, showPendingSource],
  );

  // 紙の大きさが変わるとスクロール量の指す場所がずれるので、描画の前に読んでいた場所へ戻す
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const position = readingPositionRef.current;
    if (viewport === null || position === null) return;
    const page = pageRefs.current.get(position.pageIndex)?.getBoundingClientRect();
    if (page === undefined) return;
    // ページより上の余白は、拡大率を変えても伸び縮みしない
    const scale = position.offset > 0 ? page.height / position.pageHeight : 1;
    const offset = viewport.getBoundingClientRect().top - page.top;
    viewport.scrollTop += position.offset * scale - offset;
  }, [value, spread]);

  // 描画の前に合わせないと、紙の大きさが変わったときに前の拡大率のページが一瞬見える
  useLayoutEffect(() => {
    if (!fit) return;
    const viewport = viewportRef.current;
    if (viewport === null) return;
    const updateFitPercent = () => {
      const viewportStyle = getComputedStyle(viewport);
      const width =
        viewport.clientWidth -
        Number.parseFloat(viewportStyle.paddingInlineStart) -
        Number.parseFloat(viewportStyle.paddingInlineEnd);
      const height =
        viewport.clientHeight -
        Number.parseFloat(viewportStyle.paddingBlockStart) -
        Number.parseFloat(viewportStyle.paddingBlockEnd);
      onFitChange(
        fitZoom({
          viewportWidthPx: width,
          viewportHeightPx: height,
          paperWidthMm: geometry.paperWidthMm * (spread ? 2 : 1),
          paperHeightMm: geometry.paperHeightMm,
          min,
          max,
          step,
        }),
      );
    };
    updateFitPercent();
    const observer = new ResizeObserver(updateFitPercent);
    observer.observe(viewport);
    return () => {
      observer.disconnect();
    };
  }, [fit, geometry.paperHeightMm, geometry.paperWidthMm, max, min, spread, step]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (viewport === null) return;
    const observer = new IntersectionObserver(
      (entries) => {
        let visible: IntersectionObserverEntry | undefined;
        for (const entry of entries) {
          if (
            entry.isIntersecting &&
            (visible === undefined || entry.intersectionRatio > visible.intersectionRatio)
          )
            visible = entry;
        }
        if (visible !== undefined) {
          const page = Number(visible.target.getAttribute("data-page-index"));
          visiblePageRef.current = page;
          setVisiblePage(page);
          emitViewEvent({ kind: "visible-page.change", page });
        }
      },
      { root: viewport, threshold: [0.25, 0.5, 0.75] },
    );
    for (const page of pageRefs.current.values()) observer.observe(page);
    return () => {
      observer.disconnect();
    };
  }, [pages]);

  useEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    // copy は選択範囲ではなくフォーカスのある要素に届くので、文書で受ける
    const onCopy = (event: ClipboardEvent) => {
      copyManuscriptText(event, root);
    };
    document.addEventListener("copy", onCopy);
    return () => {
      document.removeEventListener("copy", onCopy);
    };
  }, []);

  useEffect(() => {
    if (activeDiagnosticId !== null) pendingDiagnosticRef.current = activeDiagnosticId;
  }, [activeDiagnosticId, pages]);

  useEffect(() => {
    if (pendingDiagnosticRef.current !== null) showDiagnostic(pendingDiagnosticRef.current);
  }, [activeDiagnosticId, pages, contents, diagnosticRequests]);

  useEffect(() => {
    showPendingSource();
  }, [showPendingSource]);

  const ruleCellCount = Math.ceil(composed.settings.flow.lineLengthEm);
  const registerPage = (pageIndex: number, element: HTMLElement) => {
    pageRefs.current.set(pageIndex, element);
    return () => {
      pageRefs.current.delete(pageIndex);
    };
  };
  const registerDiagnostic = (pageIndex: number, id: string, element: HTMLElement) => {
    const key = diagnosticKey(pageIndex, id);
    diagnosticRefs.current.set(key, element);
    return () => {
      diagnosticRefs.current.delete(key);
    };
  };

  return (
    <div
      ref={rootRef}
      className={joinClassNames("kgv-viewer", className)}
      aria-label={ariaLabel}
      aria-busy={blank || undefined}
      lang="ja"
      data-typography={usesTypography ? selectedFont.id : undefined}
    >
      <div
        ref={viewportRef}
        className="kgv-viewport"
        onScroll={() => {
          readingPositionRef.current = measureReadingPosition(
            viewportRef.current,
            pageRefs.current,
          );
        }}
      >
        <div
          className="kgv-stack"
          data-spread={spread ? "" : undefined}
          style={pageStyle(composed, fontFamily, value)}
        >
          {contents.map(({ id, content }, pageIndex) => {
            return (
              <NovelPage
                key={id}
                content={content}
                pageIndex={pageIndex}
                pageCount={pages.length}
                pageNumber={showPageNumber ? startPageNumber + pageIndex : null}
                pageSide={pageSideAt(pageIndex, startPageSide)}
                gridRow={
                  spread
                    ? Math.floor((pageIndex + (startPageSide === "left" ? 1 : 0)) / 2) + 1
                    : undefined
                }
                showGrid={showGrid}
                ruleCellCount={ruleCellCount}
                activeDiagnosticId={activeDiagnosticId}
                container={rootRef}
                registerPage={registerPage}
                registerDiagnostic={registerDiagnostic}
                onDiagnosticSelect={handleDiagnosticSelect}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

// 診断だけが変わったときに組版をやり直さないよう、フックの戻り値として診断の変換と別のスコープに分ける
function useMeasuredComposition(
  parsed: NovelComposedManuscript["parsed"],
  settings: NovelComposedManuscript["settings"],
  typography: ReadyTypography,
) {
  "use memo";
  const prepared = typography.prepare(parsed);
  const composed = composeManuscript(prepared.parsed, {
    composer: typography.composer,
    settings,
  });
  return { prepared, composed };
}

function MeasuredNovelViewer(props: ComposedNovelViewerProps) {
  const state = useTypography(props.composed.settings.appearance.fontPreset);
  if (state.kind === "failed") return <TypographyStatus state={state} />;
  return <ComposedNovelViewer {...props} typography={state.typography} />;
}

function ComposedNovelViewer({
  typography,
  ...props
}: ComposedNovelViewerProps & Readonly<{ typography: ReadyTypography }>) {
  const { prepared, composed } = useMeasuredComposition(
    props.composed.parsed,
    props.composed.settings,
    typography,
  );
  if (!composed.ok) return <p role="alert">原稿を組版できませんでした。</p>;
  const diagnostics = props.diagnostics?.map((diagnostic) => ({
    ...diagnostic,
    range: prepared.mapRange(diagnostic.range),
  }));
  return (
    <NovelViewerRenderer
      {...props}
      composed={composed.value}
      typography={typography}
      diagnostics={diagnostics}
    />
  );
}

function AutomaticNovelViewer(props: ComposedNovelViewerProps) {
  const cache = use(TypographyContext);
  const viewer = (
    <Suspense fallback={<TypographyLoading />}>
      <MeasuredNovelViewer {...props} />
    </Suspense>
  );
  // 自前のキャッシュは書体を切り替えたときに作り直し、使わなくなった書体をすぐ解放する
  return cache === null ? (
    <TypographyProvider key={props.composed.settings.appearance.fontPreset}>
      {viewer}
    </TypographyProvider>
  ) : (
    viewer
  );
}

// 本文も枠も無ければ字幅を測らないので、書体を待たずに組める
function composeBlankPage(settings: NovelCompositionSettings): NovelComposedManuscript | null {
  const parsed = parseManuscript("");
  if (!parsed.ok) return null;
  const composed = composeManuscript(parsed.value, {
    composer: novelComposer,
    settings: { ...settings, frames: [] },
  });
  return composed.ok ? composed.value : null;
}

export function NovelViewer({
  composed,
  settings = NovelCompositionSettings.defaults,
  ...props
}: NovelViewerProps) {
  if (composed === null) {
    const blankPage = composeBlankPage(settings);
    if (blankPage === null) return <p role="alert">原稿を組版できませんでした。</p>;
    // 組版結果が届いたあとも同じ要素を使い、拡大率などの状態を引き継ぐ
    return (
      <NovelViewerRenderer {...props} composed={blankPage} diagnostics={NO_DIAGNOSTICS} blank />
    );
  }
  const { typography } = props;
  if (typography !== undefined && typography.fontPreset !== composed.settings.appearance.fontPreset)
    return <p role="alert">書体と組版設定が一致しません。</p>;
  if (typography !== undefined) return <NovelViewerRenderer {...props} composed={composed} />;
  return <AutomaticNovelViewer {...props} composed={composed} />;
}
