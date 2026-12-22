import MinusIcon from "~icons/lucide/minus";
import PlusIcon from "~icons/lucide/plus";
import FitIcon from "~icons/lucide/scan";

import { classNames } from "./class-names";
import { IconButton } from "./IconButton";

export type ZoomControlsProps = Readonly<{
  zoom: number;
  fit: boolean;
  className?: string;
  onZoomChange: (zoom: number) => void;
  onFitChange: (fit: boolean) => void;
}>;

export const ZOOM = { min: 25, max: 400, step: 25 } as const;

export function ZoomControls({
  zoom,
  fit,
  className,
  onZoomChange,
  onFitChange,
}: ZoomControlsProps) {
  // ページに合わせた倍率は半端なので、押したら隣の切りのよい倍率に移す
  const zoomOut = zoom > ZOOM.min ? (Math.ceil(zoom / ZOOM.step) - 1) * ZOOM.step : null;
  const zoomIn = zoom < ZOOM.max ? (Math.floor(zoom / ZOOM.step) + 1) * ZOOM.step : null;
  return (
    <div className={classNames("zoom-controls", className)} aria-label="ズーム">
      <IconButton
        label="縮小"
        disabled={zoomOut === null}
        onClick={() => {
          if (zoomOut !== null) onZoomChange(zoomOut);
        }}
      >
        <MinusIcon aria-hidden="true" />
      </IconButton>
      <span className="zoom-value" role="status" aria-label="現在のズーム">
        {Math.round(zoom)}%
      </span>
      <IconButton
        label="拡大"
        disabled={zoomIn === null}
        onClick={() => {
          if (zoomIn !== null) onZoomChange(zoomIn);
        }}
      >
        <PlusIcon aria-hidden="true" />
      </IconButton>
      <IconButton
        label="ページに合わせる"
        aria-pressed={fit}
        onClick={() => {
          onFitChange(true);
        }}
      >
        <FitIcon aria-hidden="true" />
      </IconButton>
    </div>
  );
}
