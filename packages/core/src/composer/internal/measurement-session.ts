import { graphemeSegmenter } from "../../internal/segmenter";
import type { NovelCompositionSettings } from "../composition-settings";
import type { MeasuredCluster } from "../measured-cluster";
import type { MeasurementRequest } from "../measurement-request";
import { MeasurementTextRange } from "../measurement-text-range";
import type { PresentationKind } from "../presentation-kind";
import { RunMeasurement } from "../run-measurement";
import type { RunMeasurer } from "../run-measurer";
import { defaultBookStyle } from "./book-style";

export type MeasurementPiece = MeasuredCluster & Readonly<{ value: string }>;

export type MeasurementSession = Readonly<{
  get: (
    text: string,
    kind: "base" | "ruby",
    presentation?: PresentationKind,
    style?: MeasurementRequest["style"],
  ) => RunMeasurement | undefined;
  pieces: (
    text: string,
    kind: "base" | "ruby",
    presentation?: PresentationKind,
    style?: MeasurementRequest["style"],
  ) => readonly MeasurementPiece[] | undefined;
}>;

export const MeasurementSession = {
  create: (provider: RunMeasurer, settings: NovelCompositionSettings): MeasurementSession => {
    const cache = new Map<string, RunMeasurement | undefined>();
    const get: MeasurementSession["get"] = (text, kind, presentation = "mixed", style) => {
      const key = `${kind}:${presentation}:${style?.weight ?? ""}:${style?.slant ?? ""}:${text}`;
      if (cache.has(key)) return cache.get(key);
      const request: MeasurementRequest =
        kind === "base"
          ? {
              text,
              kind,
              ...(style === undefined ? {} : { style }),
              presentation,
              fontPreset: settings.appearance.fontPreset,
              fontSizeQ: settings.appearance.fontSizeQ,
              scale: 1,
              writingMode: "vertical-rl",
            }
          : {
              text,
              kind,
              ...(style === undefined ? {} : { style }),
              presentation: "mixed",
              fontPreset: settings.appearance.fontPreset,
              fontSizeQ: settings.appearance.fontSizeQ,
              scale: defaultBookStyle.annotation.sizeEm,
              writingMode: "vertical-rl",
            };
      const measurement = RunMeasurement.parseFor(request, provider(request));
      cache.set(key, measurement);
      return measurement;
    };
    return {
      get,
      pieces: (text, kind, presentation, style) => {
        const full = get(text, kind, presentation, style);
        if (full === undefined) return undefined;
        if (full.kind === "clustered") {
          return full.clusters.map((cluster) => ({
            textRange: cluster.textRange,
            layoutSpan: cluster.layoutSpan,
            renderSpan: cluster.renderSpan,
            ...(cluster.fallback === true ? { fallback: true as const } : {}),
            value: text.slice(cluster.textRange.start, cluster.textRange.end),
          }));
        }
        const segments = [...graphemeSegmenter.segment(text)];
        if (kind === "base" && presentation === "tate-chu-yoko") {
          // 縦中横のランは全角1字分として扱い、構成要素はラン全体の送り幅を均等に分け合う。
          const advanceEm = full.advanceEm / segments.length;
          return segments.map(({ segment, index }, position) => {
            const span = { offsetEm: position * advanceEm, advanceEm };
            return {
              value: segment,
              textRange: MeasurementTextRange.of({ start: index, end: index + segment.length }),
              layoutSpan: span,
              renderSpan: span,
            };
          });
        }
        const pieces: MeasurementPiece[] = [];
        let offsetEm = 0;
        for (const { segment, index } of segments) {
          const measured = get(segment, kind, presentation, style);
          if (measured === undefined) return undefined;
          const cluster = measured.kind === "clustered" ? measured.clusters[0] : undefined;
          pieces.push({
            value: segment,
            textRange: MeasurementTextRange.of({ start: index, end: index + segment.length }),
            layoutSpan: { offsetEm, advanceEm: measured.advanceEm },
            renderSpan: {
              offsetEm: offsetEm + (cluster?.renderSpan.offsetEm ?? 0),
              advanceEm: cluster?.renderSpan.advanceEm ?? measured.advanceEm,
            },
            ...(cluster?.fallback === true ? { fallback: true as const } : {}),
          });
          offsetEm += measured.advanceEm;
        }
        return pieces;
      },
    };
  },
} as const;
