import { Dialog } from "@base-ui/react/dialog";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ReactNode } from "react";

import type { ExportManuscriptOptions } from "./export";
import { ExportSettings } from "./export-settings";
import type { ManuscriptOutput } from "./manuscript-session";
import { pageStem, pageText } from "./page-text";

function download(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

type Status = Readonly<{ text: string; failed: boolean }>;

const IDLE: Status = { text: "", failed: false };

async function whenStopped(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    signal.addEventListener(
      "abort",
      () => {
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

// React Compiler は import() 式を扱えないので、コンポーネントの外に置く
async function exportAndDownload(
  options: ExportManuscriptOptions & Readonly<{ signal: AbortSignal }>,
  fileName: () => string,
): Promise<Status> {
  const { signal } = options;
  try {
    // 書き出しの処理は、使うときに読み込む 読み込みは止められないので、中止されたら待つのをやめる
    const { exportManuscript, PdfExportError } = await Promise.race([
      import("./export"),
      whenStopped(signal),
    ]);
    signal.throwIfAborted();
    const result = await exportManuscript(options);
    signal.throwIfAborted();
    if (!result.ok) return { text: PdfExportError.describe(result.error), failed: true };
    download(result.value.file, `${fileName()}${result.value.suffix}`);
    return { text: "書き出しました", failed: false };
  } catch (error) {
    if (signal.aborted) return { text: "書き出しを中止しました", failed: false };
    return { text: error instanceof Error ? error.message : "書き出せませんでした", failed: true };
  }
}

type ChoicesProps<Value> = Readonly<{
  legend: string;
  name: string;
  options: ReadonlyArray<Readonly<{ value: Value; label: ReactNode }>>;
  value: Value;
  disabled: boolean;
  onChange: (value: Value) => void;
}>;

function Choices<Value extends string | number>({
  legend,
  name,
  options,
  value: selected,
  disabled,
  onChange,
}: ChoicesProps<Value>) {
  return (
    <fieldset className="kgv-export-group" disabled={disabled}>
      <legend>{legend}</legend>
      <div className="kgv-export-choices">
        {options.map(({ value, label }) => (
          <label key={value} className="kgv-export-choice">
            <input
              type="radio"
              name={name}
              checked={value === selected}
              onChange={() => {
                onChange(value);
              }}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const FORMATS = ExportSettings.formats.map((value) => ({ value, label: value.toUpperCase() }));
const BLEEDS = ExportSettings.bleeds.map((value) => ({
  value,
  label: value === 0 ? "なし" : `${value}mm`,
}));

export type ExportDialogProps = Readonly<{
  open: boolean;
  /**
   * 閉じるときに false を渡して呼ぶ 書き出しの途中は、中止するまで閉じない
   */
  onOpenChange: (open: boolean) => void;
  /**
   * 書き出す組版結果 いまの原稿と設定に合う結果が無いあいだは `null` を渡す
   */
  output: ManuscriptOutput | null;
  /**
   * プレビューに見えているページ 0 から数える
   */
  page: number;
  settings: ExportSettings;
  onSettingsChange: (settings: ExportSettings) => void;
  /**
   * PDF に書き込む文書の題名
   */
  title: string;
  /**
   * 拡張子の無いファイル名 書き出しが終わったときに呼ぶ
   */
  fileName: () => string;
  startPageSide?: "left" | "right";
  showPageNumber?: boolean;
  startPageNumber?: number;
}>;

/**
 * 原稿を PDF か画像に書き出すダイアログ 書き出しだけに効く設定を選び、進み具合を見て、途中でやめられる
 */
export function ExportDialog({
  open,
  onOpenChange,
  output,
  page: visiblePage,
  settings,
  onSettingsChange,
  title,
  fileName,
  startPageSide = "right",
  showPageNumber = true,
  startPageNumber = 1,
}: ExportDialogProps) {
  const job = useRef<AbortController | null>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const [range, setRange] = useState<"all" | "page">("all");
  const [status, setStatus] = useState(IDLE);
  const [busy, startExport] = useTransition();
  const { format, bleedMm } = settings;
  const total = output?.composed.layout.pages.length ?? 0;
  const page = Math.min(visiblePage, Math.max(0, total - 1));
  const onePage = format !== "pdf" && range === "page";

  useEffect(() => () => job.current?.abort(), []);

  const start = () => {
    if (output === null || busy) return;
    const controller = new AbortController();
    job.current = controller;
    setStatus({ text: "書き出しを準備中…", failed: false });
    startExport(async () => {
      const finished = await exportAndDownload(
        {
          composed: output.composed,
          typography: output.typography,
          format,
          page: onePage ? page : null,
          title,
          bleedMm,
          startPageSide,
          showPageNumber,
          startPageNumber,
          signal: controller.signal,
          onProgress: (done, count) => {
            setStatus({ text: `書き出し中 ${done}/${count}`, failed: false });
          },
        },
        fileName,
      );
      setStatus(finished);
    });
  };

  const downloadAlt = () => {
    if (output === null) return;
    download(
      new Blob([pageText(output.composed, page)], { type: "text/plain;charset=utf-8" }),
      `${fileName()}_${pageStem(page, total)}.alt.txt`,
    );
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setStatus(IDLE);
        onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="kgv-export-backdrop" />
        <Dialog.Popup className="kgv-export" initialFocus={startButton}>
          <Dialog.Title className="kgv-export-title">書き出し</Dialog.Title>
          <Choices
            legend="形式"
            name="kgv-export-format"
            options={FORMATS}
            value={format}
            disabled={busy}
            onChange={(value) => {
              onSettingsChange({ ...settings, format: value });
            }}
          />
          <Choices
            legend="塗り足し"
            name="kgv-export-bleed"
            options={BLEEDS}
            value={bleedMm}
            disabled={busy}
            onChange={(value) => {
              onSettingsChange({ ...settings, bleedMm: value });
            }}
          />
          {format === "pdf" ? null : (
            <Choices
              legend="ページ"
              name="kgv-export-range"
              options={[
                { value: "all", label: "全ページ" },
                { value: "page", label: `${page + 1}ページ目` },
              ]}
              value={range}
              disabled={busy}
              onChange={setRange}
            />
          )}
          {onePage ? (
            <button
              className="kgv-export-alt"
              disabled={output === null}
              onClick={downloadAlt}
              type="button"
            >
              altテキストを保存
            </button>
          ) : null}
          <div className="kgv-export-actions">
            <output className="kgv-export-status" data-failed={status.failed ? "" : undefined}>
              {status.text}
            </output>
            {busy ? (
              <button
                className="kgv-export-close"
                onClick={() => {
                  job.current?.abort();
                }}
                type="button"
              >
                中止
              </button>
            ) : (
              <Dialog.Close className="kgv-export-close">閉じる</Dialog.Close>
            )}
            {/* 書き出しの間もフォーカスを保つため、disabled にはしない */}
            <button
              aria-disabled={busy || output === null}
              className="kgv-export-start"
              onClick={start}
              ref={startButton}
              type="button"
            >
              {`${format.toUpperCase()}を書き出す`}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
