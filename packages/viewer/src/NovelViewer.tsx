import {
  composeManuscript,
  FontPreset,
  NovelCompositionSettings,
  novelComposer,
  parseManuscript,
} from "@sushichan044/kg-core";
import type {
  ComposedBook,
  ManuscriptDiagnostic,
  NovelComposedManuscript,
} from "@sushichan044/kg-core";
import {
  Suspense,
  use,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { CSSProperties, Ref, RefObject } from "react";

import { joinClassNames } from "./class-names";
import { fitZoom } from "./fit-zoom";
import { NovelPage } from "./NovelPage";
import { pageDiagnostics, useProgressivePages } from "./progressive-pages";
import { copyManuscriptText } from "./selection-text";
import type { ReadyTypography, RenderTypography } from "./typography";
import { cssFontFeatures } from "./typography-profile";
import { TypographyContext, TypographyProvider } from "./TypographyProvider";
import { TypographyLoading, TypographyStatus } from "./TypographyStatus";
import { useTypography } from "./use-typography";
import { diagnosticsByPart, isBook, viewerPagesOf } from "./viewer-pages";
import type { ViewerDiagnostic } from "./viewer-pages";

const NO_DIAGNOSTICS: readonly ManuscriptDiagnostic[] = [];
const DEFAULT_ZOOM = { value: 100, min: 1, max: Number.MAX_SAFE_INTEGER, step: 1 } satisfies Omit<
  NovelViewerZoom,
  "onChange"
>;

type CommonProps = Readonly<{
  /**
   * 本では、`part` を持つ診断をその部分だけに描く
   */
  diagnostics?: readonly ViewerDiagnostic[];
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
  ariaLabel?: string;
  /**
   * ルート要素 `.kgv-viewer` に足すクラス
   */
  className?: string;
  onViewEvent?: (event: NovelViewEvent) => void;
  onDiagnosticSelect?: (diagnostic: ManuscriptDiagnostic) => void;
  ref?: Ref<NovelViewHandle>;
}>;

export type NovelViewerProps = CommonProps &
  Readonly<{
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
    /**
     * 1 ページ目を置く側 既定は `"right"`
     */
    startPageSide?: "left" | "right";
  }>;

export type BookViewerProps = CommonProps &
  Readonly<{
    composed: ComposedBook;
    /**
     * 組版に使った書体
     */
    typography: RenderTypography;
    /**
     * 本では、ページの左右は番号で決まる
     */
    startPageSide?: never;
  }>;

type ViewerProps = NovelViewerProps | BookViewerProps;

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
  getVisiblePage: () => number;
}>;

type NovelStyle = CSSProperties & {
  "--kgv-cell-size": string;
  "--kgv-line-gap": string;
  "--kgv-line-length": number;
  "--kgv-stage-gap": string;
  "--kgv-margin-top": string;
  "--kgv-margin-bottom": string;
  "--kgv-margin-inner": string;
  "--kgv-margin-outer": string;
  "--kgv-manuscript-font": string;
  "--kgv-fallback-font": string;
  "--kgv-font-features": string;
  "--kgv-western-kerning": string;
  "--kgv-font-synthesis": string;
  "--kgv-page-height": string;
  "--kgv-page-width": string;
  "--kgv-folio-top": string;
};

// 同梱フォントに無い字は、先頭のフォントを除いた並びで描く
// 同梱フォントと代替フォントが同じ行に混ざると、縦組ではベースラインの合わせ方の差が左右のずれになる
function fallbackFontFamily(family: string): string {
  const separator = family.indexOf(",");
  return separator === -1 ? family : family.slice(separator + 1).trim();
}

// 指定されたページへ移動する。ページの要素がまだ無ければ、描画されるまで保留する。
function scrollPageIntoView(
  index: number,
  pageCount: number,
  refs: Readonly<{
    pages: RefObject<Array<HTMLElement | null>>;
    pending: RefObject<number | null>;
    visible: RefObject<number>;
  }>,
  draw: (index: number) => void,
): void {
  const target = Math.min(Math.max(Math.trunc(index), 0), pageCount - 1);
  refs.visible.current = target;
  draw(target);
  const page = refs.pages.current[target];
  if (page === null || page === undefined) refs.pending.current = target;
  else {
    refs.pending.current = null;
    page.scrollIntoView({ block: "start" });
  }
}

// 診断が同じなら、柱やノンブルが変わっても本文を描き直さないよう、ページの並びと別に覚える
function useDiagnosticsByPart(...args: Parameters<typeof diagnosticsByPart>) {
  "use memo";
  const [diagnostics, partCount] = args;
  return diagnosticsByPart(diagnostics, partCount);
}

// 組版結果が変わらないあいだ同じ値を保つよう、フックの戻り値として描画のスコープと分ける
function useViewerPages(...args: Parameters<typeof viewerPagesOf>) {
  "use memo";
  const [composed, byPart, startPageSide] = args;
  return viewerPagesOf(composed, byPart, startPageSide);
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
  ariaLabel = "小説プレビュー",
  className,
  onViewEvent,
  onDiagnosticSelect,
  blank = false,
}: (ComposedNovelViewerProps | BookViewerProps) & Readonly<{ blank?: boolean }>) {
  const byPart = useDiagnosticsByPart(diagnostics, isBook(composed) ? composed.parts.length : 1);
  const {
    kind,
    settings,
    geometry,
    source: pages,
    contents: sources,
    frames,
  } = useViewerPages(composed, byPart, startPageSide);
  const pageCount = sources.length;
  const firstSide = frames[0]?.side ?? startPageSide;
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Array<HTMLElement | null>>([]);
  const diagnosticRefs = useRef(new Map<string, HTMLElement>());
  const pendingPageRef = useRef<number | null>(null);
  const pendingDiagnosticRef = useRef<string | null>(null);
  const [diagnosticRequests, setDiagnosticRequests] = useState(0);
  const visiblePageRef = useRef(0);
  const [visiblePage, setVisiblePage] = useState(0);
  const [uncontrolledZoom, setUncontrolledZoom] = useState(DEFAULT_ZOOM.value);
  const { max, min, step } = zoom ?? DEFAULT_ZOOM;
  const value = zoom?.value ?? uncontrolledZoom;
  const onChange = zoom?.onChange ?? setUncontrolledZoom;
  const selectedFont = FontPreset.of(settings.appearance.fontPreset);
  const usesTypography = typography !== undefined;
  const fontFamily = usesTypography ? typography.fontFamily : selectedFont.family;
  const onFitChange = useEffectEvent((percent: number) => {
    onChange(percent);
  });
  const emitViewEvent = useEffectEvent((event: NovelViewEvent) => {
    onViewEvent?.(event);
  });

  const contents = useProgressivePages(sources, visiblePage);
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
    const element = diagnosticRefs.current.get(id);
    if (element !== undefined) {
      element.scrollIntoView({ block: "center", inline: "center" });
      return;
    }
    const target = diagnostics.find((diagnostic) => diagnostic.id === id);
    if (target === undefined) return;
    const page = sources.findIndex(
      (candidate) =>
        candidate.diagnostics.includes(target) &&
        pageDiagnostics(candidate.page, [target]).length > 0,
    );
    // 描いてあっても帯が無い診断は、待っても現れない
    if (page === -1 || contents[page]?.content?.diagnostics === sources[page]?.diagnostics) return;
    pendingDiagnosticRef.current = id;
    setVisiblePage(page);
  });

  useImperativeHandle(
    ref,
    () => ({
      scrollToPage: (index: number) => {
        scrollPageIntoView(
          index,
          pageCount,
          { pages: pageRefs, pending: pendingPageRef, visible: visiblePageRef },
          setVisiblePage,
        );
      },
      scrollToDiagnostic: (id: string) => {
        pendingDiagnosticRef.current = id;
        setDiagnosticRequests((count) => count + 1);
      },
      getVisiblePage: () => visiblePageRef.current,
    }),
    [pageCount],
  );

  useEffect(() => {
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
    const pending = pendingPageRef.current;
    if (pending === null) return;
    scrollPageIntoView(
      pending,
      pageCount,
      { pages: pageRefs, pending: pendingPageRef, visible: visiblePageRef },
      setVisiblePage,
    );
  }, [pages, pageCount]);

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
    for (const page of pageRefs.current) if (page !== null) observer.observe(page);
    return () => {
      observer.disconnect();
    };
  }, [pages, pageCount]);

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

  const style: NovelStyle = {
    "--kgv-cell-size": `${geometry.cellSizeMm * (value / 100)}mm`,
    "--kgv-line-gap": `${geometry.lineGapMm * (value / 100)}mm`,
    "--kgv-line-length": settings.flow.lineLengthEm,
    "--kgv-stage-gap": `${geometry.stageGapMm * (value / 100)}mm`,
    "--kgv-margin-top": `${geometry.topMm * (value / 100)}mm`,
    "--kgv-margin-bottom": `${geometry.bottomMm * (value / 100)}mm`,
    "--kgv-margin-inner": `${geometry.innerMm * (value / 100)}mm`,
    "--kgv-margin-outer": `${geometry.outerMm * (value / 100)}mm`,
    "--kgv-manuscript-font": fontFamily,
    "--kgv-fallback-font": fallbackFontFamily(fontFamily),
    "--kgv-font-features": cssFontFeatures(selectedFont),
    "--kgv-western-kerning": selectedFont.rendering.westernKerning,
    "--kgv-font-synthesis": selectedFont.rendering.synthesis,
    "--kgv-page-height": `${geometry.paperHeightMm * (value / 100)}mm`,
    "--kgv-page-width": `${geometry.paperWidthMm * (value / 100)}mm`,
    "--kgv-folio-top": `${10 * (value / 100)}mm`,
  };
  const ruleCellCount = Math.ceil(settings.flow.lineLengthEm);
  const registerPage = (pageIndex: number, element: HTMLElement | null) => {
    pageRefs.current[pageIndex] = element;
  };
  const registerDiagnostic = (id: string, element: HTMLButtonElement | null) => {
    if (element === null) diagnosticRefs.current.delete(id);
    else diagnosticRefs.current.set(id, element);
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
      <div ref={viewportRef} className="kgv-viewport">
        <div className="kgv-stack" data-spread={spread ? "" : undefined} style={style}>
          {contents.map(({ id, pageIndex, content }) => {
            return (
              <NovelPage
                key={id}
                content={content}
                pageIndex={pageIndex}
                pageCount={pageCount}
                kind={kind}
                pageSide={frames[pageIndex]?.side ?? firstSide}
                runningHead={frames[pageIndex]?.runningHead ?? null}
                folio={frames[pageIndex]?.folio ?? null}
                opening={frames[pageIndex]?.opening ?? null}
                gridRow={
                  spread
                    ? Math.floor((pageIndex + (firstSide === "left" ? 1 : 0)) / 2) + 1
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

function showsBook(props: ViewerProps): props is BookViewerProps {
  return props.composed !== null && isBook(props.composed);
}

// 本文が無ければ字幅を測らないので、書体を待たずに組める
function composeBlankPage(settings: NovelCompositionSettings): NovelComposedManuscript | null {
  const parsed = parseManuscript("");
  if (!parsed.ok) return null;
  const composed = composeManuscript(parsed.value, { composer: novelComposer, settings });
  return composed.ok ? composed.value : null;
}

function TypographyMismatch() {
  return <p role="alert">書体と組版設定が一致しません。</p>;
}

export function NovelViewer(props: ViewerProps) {
  if (showsBook(props)) {
    const { fontPreset } = props.composed.settings.composition.appearance;
    if (props.typography.fontPreset !== fontPreset) return <TypographyMismatch />;
    return <NovelViewerRenderer {...props} />;
  }
  const { composed, settings = NovelCompositionSettings.defaults, ...rest } = props;
  if (composed === null) {
    const blankPage = composeBlankPage(settings);
    if (blankPage === null) return <p role="alert">原稿を組版できませんでした。</p>;
    // 組版結果が届いたあとも同じ要素を使い、拡大率などの状態を引き継ぐ
    return (
      <NovelViewerRenderer {...rest} composed={blankPage} diagnostics={NO_DIAGNOSTICS} blank />
    );
  }
  const { typography } = rest;
  if (typography === undefined) return <AutomaticNovelViewer {...rest} composed={composed} />;
  if (typography.fontPreset !== composed.settings.appearance.fontPreset)
    return <TypographyMismatch />;
  return <NovelViewerRenderer {...rest} composed={composed} />;
}
