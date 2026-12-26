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

const BLEEDS = [
  { value: 0, label: "なし（原寸）" },
  { value: 3, label: "3mm" },
  { value: 5, label: "5mm" },
] as const;

const FLOWS = [
  ["lineLengthEm", "一行の字数"],
  ["linesPerStage", "一段の行数"],
  ["stagesPerPage", "一頁の段数"],
] as const;

const MARGINS = [
  ["topMm", "天"],
  ["bottomMm", "地"],
  ["innerMm", "ノド"],
  ["outerMm", "小口"],
] as const;

type FlowKey = keyof NovelCompositionSettings["flow"];
type OffsetScope = keyof NovelCompositionSettings["offsets"];
type OffsetEdge = "leading" | "trailing";

function numericValue(value: string): number | null {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * いまの紙面の余白を、入力欄で扱いやすい桁数にする
 */
function currentMargins({ topMm, bottomMm, innerMm, outerMm }: ManuscriptPageSettings) {
  // 切り上げると、行や字が 1 つ入らなくなることがある
  const rounded = (mm: number) => Math.floor(mm * 100 + 1e-6) / 100;
  return {
    topMm: rounded(topMm),
    bottomMm: rounded(bottomMm),
    innerMm: rounded(innerMm),
    outerMm: rounded(outerMm),
  };
}

export function SettingsPanel({
  notation,
  composition: savedComposition,
  margins: savedMargins,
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
  status,
  onNotationChange,
  onBleedChange,
  onLayoutChange,
  onGridChange,
}: SettingsPanelProps) {
  const [pending, setPending] = useState<Readonly<{
    base: NovelCompositionSettings;
    value: PageLayout;
  }> | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const draft = pending?.base === savedComposition ? pending.value : null;
  const layout = draft ?? {
    composition: savedComposition,
    margins: savedMargins,
  };
  const { composition, margins } = layout;
  const fixed =
    margins === null && NovelCompositionSettings.isFixedPaper(composition.appearance.paperSize);

  const acceptLayout = (next: PageLayout) => {
    // 余白を指定しているあいだは、紙や文字サイズなどを変えても余白を保ち、字数と行数を決め直す
    const candidate =
      next.margins === null
        ? next
        : {
            ...next,
            composition: NovelCompositionSettings.forMargins(next.margins, next.composition),
          };
    const result = v.safeParse(NovelCompositionSettings.schema, candidate.composition);
    if (result.success) {
      setPending(null);
      onLayoutChange({ ...candidate, composition: result.output });
    } else {
      setPending({ base: savedComposition, value: candidate });
      // 直すための入力欄は折りたたみの中にある
      setDetailsOpen(true);
    }
  };
  const accept = (candidate: NovelCompositionSettings) => {
    acceptLayout({ ...layout, composition: candidate });
  };
  const changeMargin = (key: (typeof MARGINS)[number][0], value: string) => {
    const parsed = numericValue(value);
    if (parsed === null || parsed < 0 || margins === null) return;
    acceptLayout({ ...layout, margins: { ...margins, [key]: parsed } });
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
          {margins === null
            ? "用紙に収まりません。「組版の詳細」で、字数・行数・段数・文字サイズ・空き行を調整してください。"
            : "この余白では本文を組めません。本文が10字×10行以上入るように、余白・段数・文字サイズ・空き行を調整してください。"}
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
            <p>{composition.appearance.paperSize.toUpperCase()}は決まった組み方で表示します。</p>
            <p>
              {composition.flow.lineLengthEm}字×{composition.flow.linesPerStage}行×
              {composition.flow.stagesPerPage}段、文字サイズ{composition.appearance.fontSizeQ}Q
            </p>
            <p>
              行間{composition.page.lineGapMm * 4}H、行送り
              {composition.appearance.fontSizeQ + composition.page.lineGapMm * 4}H、段間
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
            {margins === null ? null : (
              <p>
                余白に合わせて、{composition.flow.lineLengthEm}字×{composition.flow.linesPerStage}
                行で組みます。
              </p>
            )}
            {(margins === null ? FLOWS : FLOWS.filter(([key]) => key === "stagesPerPage")).map(
              ([key, label]) => (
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
              ),
            )}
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
          <span>塗り足し</span>
          <select
            value={bleedMm}
            onChange={(event) => {
              const bleed = BLEEDS.find(({ value }) => String(value) === event.currentTarget.value);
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
          <span>余白</span>
          <select
            value={margins === null ? "standard" : "custom"}
            onChange={(event) => {
              if (event.currentTarget.value === "custom")
                acceptLayout({ ...layout, margins: currentMargins(composition.page) });
              else
                acceptLayout({
                  ...layout,
                  margins: null,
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
        {margins === null ? null : (
          <fieldset className="settings-group">
            <legend>仕上がりの端からの余白</legend>
            {MARGINS.map(([key, label]) => (
              <label key={key} className="control">
                <span>{label}（mm）</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={margins[key]}
                  onChange={(event) => {
                    changeMargin(key, event.currentTarget.value);
                  }}
                />
              </label>
            ))}
          </fieldset>
        )}
        <label className="select-control">
          <span>開始ページの位置</span>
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
      </details>
      {status ? (
        <p className="status" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}
