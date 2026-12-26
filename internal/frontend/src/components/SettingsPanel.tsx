import {
  FontPreset,
  FontPresetId,
  FontSizeQ,
  NovelCompositionSettings,
  NovelFlowSettings,
  ManuscriptPageSettings,
  PaperSize,
  PaperSizeId,
} from "@sushichan044/kg-core";
import type { PageFitError } from "@sushichan044/kg-core";
import { useState } from "react";
import * as v from "valibot";

import { StartPageNumberSchema } from "../lib/storage";
import type { ManuscriptNotation, ManuscriptPreferences, PageLayout } from "../lib/storage";

type SettingsPanelProps = PageLayout &
  Readonly<{
    notation: ManuscriptNotation;
    showGrid: boolean;
    spread: boolean;
    startPageSide: "left" | "right";
    showPageNumber: boolean;
    startPageNumber: number;
    imageFormat: ManuscriptPreferences["imageFormat"];
    onSpreadChange: (spread: boolean) => void;
    onStartPageSideChange: (side: "left" | "right") => void;
    onPageNumberChange: (showPageNumber: boolean) => void;
    onStartPageNumberChange: (startPageNumber: number) => void;
    onImageFormatChange: (imageFormat: ManuscriptPreferences["imageFormat"]) => void;
    status: string;
    onNotationChange: (notation: ManuscriptNotation) => void;
    bleedMm: ManuscriptPreferences["bleedMm"];
    onBleedChange: (bleedMm: ManuscriptPreferences["bleedMm"]) => void;
    onLayoutChange: (layout: PageLayout) => void;
    onGridChange: (showGrid: boolean) => void;
  }>;

const FLOWS = [
  ["lineLengthEm", "1行の字数"],
  ["linesPerStage", "1段の行数"],
  ["stagesPerPage", "1ページの段数"],
] as const;

const MARGINS = [
  ["topMm", "天"],
  ["bottomMm", "地"],
  ["innerMm", "ノド"],
  ["outerMm", "小口"],
] as const;

const BLEEDS = [
  { value: 0, label: "なし" },
  { value: 3, label: "3mm" },
  { value: 5, label: "5mm" },
] as const;

type FlowKey = keyof NovelCompositionSettings["flow"];
type OffsetScope = keyof NovelCompositionSettings["offsets"];
type OffsetEdge = "leading" | "trailing";

function numericValue(value: string): number | null {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const GAPS = [
  ["linePitchQ", "行送り（Q）"],
  ["stageGapMm", "段間（mm）"],
] as const;

type Spacing = NonNullable<PageLayout["spacing"]>;

const rounded = (mm: number) => Number(mm.toFixed(2));
// 広げる向きに丸めると、余白ちょうどに組んだ版面が収まらなくなる
const roundedDown = (mm: number) => Math.floor(mm * 100 + 1e-6) / 100;

const linePitchQ = ({ appearance, page }: NovelCompositionSettings) =>
  appearance.fontSizeQ + page.lineGapMm * 4;

/**
 * いまの紙面の余白を、入力欄で扱いやすい桁数にする 行送りと段間は自動で決める
 */
function currentSpacing({ topMm, bottomMm, innerMm, outerMm }: ManuscriptPageSettings): Spacing {
  return {
    topMm: roundedDown(topMm),
    bottomMm: roundedDown(bottomMm),
    innerMm: roundedDown(innerMm),
    outerMm: roundedDown(outerMm),
    linePitchQ: null,
    stageGapMm: null,
  };
}

function refusalMessage(error: PageFitError): string {
  if (error.kind === "InvalidSettings")
    return "この設定では組めません。字数、行数、段数、行送り（文字サイズの1.5倍以上）、空き行を調整してください。";
  const short = [
    { label: "横", mm: error.widthMm },
    { label: "縦", mm: error.heightMm },
  ]
    .filter(({ mm }) => mm > 0)
    .map(({ label, mm }) => `${label}に${Math.ceil(mm * 10) / 10}mm`)
    .join("、");
  return `本文が余白の内側に収まりません。${short}足りません。`;
}

export function SettingsPanel({
  notation,
  composition: savedComposition,
  spacing: savedSpacing,
  bleedMm,
  showGrid,
  spread,
  startPageSide,
  showPageNumber,
  startPageNumber,
  imageFormat,
  onSpreadChange,
  onStartPageSideChange,
  onPageNumberChange,
  onStartPageNumberChange,
  onImageFormatChange,
  onBleedChange,
  status,
  onNotationChange,
  onLayoutChange,
  onGridChange,
}: SettingsPanelProps) {
  const [pending, setPending] = useState<Readonly<{
    base: NovelCompositionSettings;
    value: PageLayout;
  }> | null>(null);
  const [fillRefusal, setFillRefusal] = useState<Readonly<{
    base: NovelCompositionSettings;
    error: PageFitError;
  }> | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const draft = pending?.base === savedComposition ? pending.value : null;
  const layout = draft ?? {
    composition: savedComposition,
    spacing: savedSpacing,
  };
  const { composition, spacing } = layout;
  const fixed =
    spacing === null && NovelCompositionSettings.isFixedPaper(composition.appearance.paperSize);

  const placed =
    spacing === null ? null : NovelCompositionSettings.forMargins(spacing, composition);
  const acceptLayout = (next: PageLayout) => {
    if (next.spacing !== null) {
      // 紙や文字サイズなどを変えても、指定した余白、行送り、段間を保つ
      const result = NovelCompositionSettings.forMargins(next.spacing, next.composition);
      if (result.ok) {
        setPending(null);
        onLayoutChange({ ...next, composition: result.value });
        return;
      }
    } else {
      const result = v.safeParse(NovelCompositionSettings.schema, next.composition);
      if (result.success) {
        setPending(null);
        onLayoutChange({ ...next, composition: result.output });
        return;
      }
    }
    setPending({ base: savedComposition, value: next });
    // 直すための入力欄は折りたたみの中にある
    setDetailsOpen(true);
  };
  const accept = (candidate: NovelCompositionSettings) => {
    acceptLayout({ ...layout, composition: candidate });
  };
  const changeMargin = (key: (typeof MARGINS)[number][0], value: string) => {
    const parsed = numericValue(value);
    if (parsed === null || parsed < 0 || spacing === null) return;
    acceptLayout({ ...layout, spacing: { ...spacing, [key]: parsed } });
  };
  const changeGap = (key: (typeof GAPS)[number][0], value: string) => {
    if (spacing === null) return;
    const parsed = numericValue(value);
    if (parsed !== null && parsed < 0) return;
    acceptLayout({ ...layout, spacing: { ...spacing, [key]: parsed } });
  };
  const fill = () => {
    if (spacing === null) return;
    const result = NovelCompositionSettings.fillMargins(spacing, composition);
    if (result.ok) acceptLayout({ ...layout, composition: result.value });
    else setFillRefusal({ base: savedComposition, error: result.error });
  };
  const recenter = (candidate: NovelCompositionSettings) => {
    accept({
      ...candidate,
      page: ManuscriptPageSettings.centered(candidate.flow, candidate.appearance),
    });
  };
  const changeFlow = (key: FlowKey, value: string) => {
    const parsed = numericValue(value);
    if (parsed === null) return;
    recenter({ ...composition, flow: { ...composition.flow, [key]: parsed } });
  };
  const changeOffset = (scope: OffsetScope, edge: OffsetEdge, value: string) => {
    const parsed = numericValue(value);
    if (parsed === null) return;
    accept({
      ...composition,
      offsets: {
        ...composition.offsets,
        [scope]: { ...composition.offsets[scope], [edge]: parsed },
      },
    });
  };
  return (
    <div className="settings-panel">
      <fieldset className="settings-group">
        <legend className="visually-hidden">原稿の設定</legend>
        <label className="select-control">
          <span>記法</span>
          <select
            value={notation}
            onChange={(event) => {
              onNotationChange(event.currentTarget.value === "kakuyomu" ? "kakuyomu" : "pixiv");
            }}
          >
            <option value="pixiv">Pixiv</option>
            <option value="kakuyomu">カクヨム</option>
          </select>
        </label>
        <label className="select-control">
          <span>用紙</span>
          <select
            value={composition.appearance.paperSize}
            onChange={(event) => {
              const paperSize = event.currentTarget.value;
              if (!PaperSizeId.is(paperSize)) return;
              accept(NovelCompositionSettings.forPaper(paperSize, composition));
            }}
          >
            {PaperSize.all.map((paper) => (
              <option key={paper.id} value={paper.id}>
                {paper.label}
              </option>
            ))}
          </select>
        </label>
        <label className="select-control">
          <span>書体</span>
          <select
            value={composition.appearance.fontPreset}
            onChange={(event) => {
              const fontPreset = event.currentTarget.value;
              if (!FontPresetId.is(fontPreset)) return;
              accept({
                ...composition,
                appearance: { ...composition.appearance, fontPreset },
              });
            }}
          >
            {FontPreset.all.map((font) => (
              <option key={font.id} value={font.id}>
                {font.label}
              </option>
            ))}
          </select>
        </label>
        <div className="toggle-controls">
          <label>
            <input
              type="checkbox"
              checked={showGrid}
              onChange={(event) => {
                onGridChange(event.currentTarget.checked);
              }}
            />
            マス目
          </label>
          <label>
            <input
              type="checkbox"
              checked={spread}
              onChange={(event) => {
                onSpreadChange(event.currentTarget.checked);
              }}
            />
            見開き表示
          </label>
          <label>
            <input
              type="checkbox"
              checked={showPageNumber}
              onChange={(event) => {
                onPageNumberChange(event.currentTarget.checked);
              }}
            />
            ノンブル
          </label>
        </div>
      </fieldset>
      {draft !== null ? (
        <p className="paper-warning" role="alert">
          {placed?.ok === false
            ? refusalMessage(placed.error)
            : "用紙に収まりません。字数、行数、段数、文字サイズ、空き行を調整してください。"}
        </p>
      ) : null}

      <details
        className="settings-section"
        open={detailsOpen}
        onToggle={(event) => {
          setDetailsOpen(event.currentTarget.open);
        }}
      >
        <summary>組版の詳細</summary>
        {fixed ? (
          <section className="fixed-format" aria-label="固定組版">
            <p>
              {composition.flow.lineLengthEm}字×{composition.flow.linesPerStage}行×
              {composition.flow.stagesPerPage}段、文字サイズ{composition.appearance.fontSizeQ}Q
            </p>
            <p>
              行送り{linePitchQ(composition)}Q、段間
              {composition.page.stageGapMm}mm
            </p>
            <p>
              天{composition.page.topMm}mm、地{composition.page.bottomMm}mm、ノド
              {composition.page.innerMm}mm、小口{composition.page.outerMm}mm
            </p>
          </section>
        ) : (
          <fieldset className="settings-group">
            <legend>字数と行数</legend>
            {FLOWS.map(([key, label]) => (
              <label key={key} className="control">
                <span>{label}</span>
                <input
                  type="number"
                  min={NovelFlowSettings.ranges[key].min}
                  max={NovelFlowSettings.ranges[key].max}
                  value={composition.flow[key]}
                  onChange={(event) => {
                    changeFlow(key, event.currentTarget.value);
                  }}
                />
              </label>
            ))}
            <label className="control">
              <span>文字サイズ（Q）</span>
              <input
                type="number"
                min={0.1}
                step={0.1}
                value={composition.appearance.fontSizeQ}
                onChange={(event) => {
                  const fontSizeQ = numericValue(event.currentTarget.value);
                  if (fontSizeQ !== null && FontSizeQ.is(fontSizeQ)) {
                    recenter({
                      ...composition,
                      appearance: { ...composition.appearance, fontSizeQ },
                    });
                  }
                }}
              />
            </label>
          </fieldset>
        )}
        <label className="select-control">
          <span>余白</span>
          <select
            value={spacing === null ? "standard" : "custom"}
            onChange={(event) => {
              if (event.currentTarget.value === "custom")
                acceptLayout({ ...layout, spacing: currentSpacing(composition.page) });
              else
                acceptLayout({
                  ...layout,
                  spacing: null,
                  composition: NovelCompositionSettings.forPaper(
                    composition.appearance.paperSize,
                    composition,
                  ),
                });
            }}
          >
            <option value="standard">標準</option>
            <option value="custom">指定する</option>
          </select>
        </label>
        {spacing === null ? null : (
          <fieldset className="settings-group">
            <legend className="visually-hidden">余白と行送り</legend>
            {MARGINS.map(([key, label]) => (
              <label key={key} className="control">
                <span>
                  {label}（mm）
                  {/* 余りは余白を広げて吸収するので、入力と違うときだけ実際の値を出す */}
                  {placed?.ok === true && rounded(placed.value.page[key]) > spacing[key] ? (
                    <span className="actual-value">実際 {rounded(placed.value.page[key])}</span>
                  ) : null}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={spacing[key]}
                  onChange={(event) => {
                    changeMargin(key, event.currentTarget.value);
                  }}
                />
              </label>
            ))}
            {GAPS.filter(([key]) => key === "linePitchQ" || composition.flow.stagesPerPage > 1).map(
              ([key, label]) => (
                <label key={key} className="control">
                  <span>{label}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    placeholder={
                      placed?.ok === true
                        ? `自動 ${rounded(key === "linePitchQ" ? linePitchQ(placed.value) : placed.value.page.stageGapMm)}`
                        : "自動"
                    }
                    defaultValue={spacing[key] ?? ""}
                    onChange={(event) => {
                      // 「1.」のような入力の途中を、空欄（自動）と取り違えない
                      if (!event.currentTarget.validity.badInput)
                        changeGap(key, event.currentTarget.value);
                    }}
                    onBlur={(event) => {
                      event.currentTarget.value = String(spacing[key] ?? "");
                    }}
                  />
                </label>
              ),
            )}
            <button type="button" onClick={fill}>
              字数と行数を余白に合わせる
            </button>
            {draft === null && fillRefusal?.base === savedComposition ? (
              <p role="alert">{refusalMessage(fillRefusal.error)}</p>
            ) : null}
          </fieldset>
        )}
        <fieldset className="settings-group">
          <legend>空き行</legend>
          {(
            [
              ["document", "原稿"],
              ["page", "ページ"],
              ["stage", "段"],
            ] as const
          ).flatMap(([scope, scopeLabel]) =>
            (["leading", "trailing"] as const).map((edge) => (
              <label key={`${scope}-${edge}`} className="control">
                <span>
                  {scopeLabel}
                  {edge === "leading" ? "先頭" : "末尾"}
                </span>
                <input
                  type="number"
                  min={0}
                  value={composition.offsets[scope][edge]}
                  onChange={(event) => {
                    changeOffset(scope, edge, event.currentTarget.value);
                  }}
                />
              </label>
            )),
          )}
        </fieldset>
        <fieldset className="settings-group">
          <legend>ページ</legend>
          <label className="select-control">
            <span>開始ページ</span>
            <select
              value={startPageSide}
              onChange={(event) => {
                onStartPageSideChange(event.currentTarget.value === "left" ? "left" : "right");
              }}
            >
              <option value="right">右</option>
              <option value="left">左</option>
            </select>
          </label>
          {showPageNumber ? (
            <label className="control">
              <span>ノンブルの開始番号</span>
              <input
                type="number"
                min={1}
                max={9999}
                defaultValue={startPageNumber}
                onChange={(event) => {
                  const parsed = v.safeParse(
                    StartPageNumberSchema,
                    event.currentTarget.valueAsNumber,
                  );
                  if (parsed.success) onStartPageNumberChange(parsed.output);
                }}
                // 入力の途中の空欄や範囲外の値は保存せず、欄を離れたら保存した値に戻す
                onBlur={(event) => {
                  event.currentTarget.value = String(startPageNumber);
                }}
              />
            </label>
          ) : null}
        </fieldset>
        <fieldset className="settings-group">
          <legend>書き出し</legend>
          <label className="select-control">
            <span>塗り足し</span>
            <select
              value={bleedMm}
              onChange={(event) => {
                const bleed = BLEEDS.find(
                  ({ value }) => String(value) === event.currentTarget.value,
                );
                if (bleed !== undefined) onBleedChange(bleed.value);
              }}
            >
              {BLEEDS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="select-control">
            <span>画像の形式</span>
            <select
              value={imageFormat}
              onChange={(event) => {
                onImageFormatChange(event.currentTarget.value === "bmp" ? "bmp" : "png");
              }}
            >
              <option value="png">PNG</option>
              <option value="bmp">BMP</option>
            </select>
          </label>
        </fieldset>
      </details>
      {status ? (
        <p className="status" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}
