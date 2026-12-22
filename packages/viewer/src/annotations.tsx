import { ManuscriptRange } from "@sushichan044/kg-core";
import type {
  AnnotationPlacement,
  ComposedAnnotationFragment,
  NovelLine,
  SingleGlyphUnit,
} from "@sushichan044/kg-core";
import type { CSSProperties, ReactNode } from "react";

import { joinClassNames } from "./class-names";
import { annotationKey } from "./rendered-page";
import { splitUprightHalfwidth } from "./upright-halfwidth";

export type PositionedStyle = CSSProperties & {
  "--kgv-item-advance": number;
  "--kgv-item-offset": number;
};

type DecorationStyle = PositionedStyle & {
  "--kgv-decoration-block-offset": number;
  "--kgv-decoration-block-size": number;
};

export function decorationStyle(placement: AnnotationPlacement): DecorationStyle {
  return {
    "--kgv-item-offset": placement.inlineSpan.offsetEm,
    "--kgv-item-advance": placement.inlineSpan.advanceEm,
    "--kgv-decoration-block-offset": placement.blockOffsetEm,
    "--kgv-decoration-block-size": placement.blockSizeEm,
  };
}

export function annotationsForRange(
  line: NovelLine,
  range: SingleGlyphUnit["range"],
): readonly ComposedAnnotationFragment[] {
  return line.annotations.filter(
    (annotation) =>
      annotation.kind !== "ruby" && ManuscriptRange.overlaps(annotation.fragmentRange, range),
  );
}

export function wrapAnnotations(
  annotations: readonly ComposedAnnotationFragment[],
  children: ReactNode,
): ReactNode {
  return annotations.reduceRight<ReactNode>((wrapped, annotation) => {
    switch (annotation.kind) {
      case "bold": {
        return (
          <strong key={annotationKey(annotation)} data-annotation="bold">
            {wrapped}
          </strong>
        );
      }
      case "italic": {
        return (
          <em key={annotationKey(annotation)} data-annotation="italic">
            {wrapped}
          </em>
        );
      }
      case "emphasis": {
        // 圏点そのものは、ここではなく下のレイヤーが配置する。
        // text-emphasis は圏点の空きを文字自身のボックスの内側に確保し、
        // そのボックスのどこに置くかはエンジンごとに異なる。そのため文字がこまからずれてしまう。
        return (
          <span key={annotationKey(annotation)} data-annotation="emphasis">
            {wrapped}
          </span>
        );
      }
      case "ruby": {
        return wrapped;
      }
    }
  }, children);
}

// ルビは選択範囲に入らないよう生成コンテンツで描くので、半角形も部分ごとの生成コンテンツに分ける
function rubyReading(value: string): { "data-text"?: string; children?: ReactNode } {
  const parts = splitUprightHalfwidth(value);
  if (parts.every(({ combined }) => !combined)) return { "data-text": value };
  return {
    children: (
      <span className="kgv-upright-parts">
        {parts.map(({ start, text, combined }) => (
          <span
            key={start}
            className={joinClassNames(
              "kgv-upright-part",
              combined ? "kgv-upright-halfwidth" : undefined,
            )}
            data-text={text}
          />
        ))}
      </span>
    ),
  };
}

export function renderRuby(annotation: Extract<ComposedAnnotationFragment, { kind: "ruby" }>) {
  return (
    <ruby
      key={annotationKey(annotation)}
      className="kgv-annotation kgv-ruby-fragment"
      data-annotation="ruby"
      data-ruby-fit={annotation.rubyKind}
      aria-hidden="true"
    >
      <span className="kgv-ruby-base-placeholder" />
      <rt>
        <span className="kgv-ruby">
          {annotation.readingItems.map((item) => (
            <span
              key={`${item.textRange.start}:${item.value}`}
              className={joinClassNames(
                "kgv-ruby-character",
                item.fallback === true && "kgv-glyph-fallback",
              )}
              data-side={item.placement.side}
              style={decorationStyle(item.placement)}
              {...rubyReading(item.value)}
            />
          ))}
        </span>
      </rt>
    </ruby>
  );
}
