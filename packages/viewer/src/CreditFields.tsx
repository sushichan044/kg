import type { ManuscriptCredits } from "@sushichan044/kg-core";

import { joinClassNames } from "./class-names";

const FIELDS = [
  { key: "title", label: "タイトル" },
  { key: "author", label: "著者" },
] as const;

export type CreditFieldsProps = Readonly<{
  credits: ManuscriptCredits;
  onChange: (credits: ManuscriptCredits) => void;
  /**
   * 題名か著者名が、置いた枠に収まっていない `layout.frames` の `overflows` を渡す
   */
  overflows?: boolean;
  className?: string;
}>;

/**
 * 先頭のページに載せる題名と著者名の欄 紙面に置くのは kg-core の `ManuscriptCredits.place`
 */
export function CreditFields({
  credits,
  onChange,
  overflows = false,
  className,
}: CreditFieldsProps) {
  return (
    <div className={joinClassNames("kgv-credits", className)}>
      {FIELDS.map(({ key, label }) => (
        <label key={key} className="kgv-credit">
          <span>{label}</span>
          <input
            type="text"
            value={credits[key]}
            onChange={(event) => {
              onChange({ ...credits, [key]: event.currentTarget.value });
            }}
          />
        </label>
      ))}
      {overflows ? <p role="alert">タイトルか著者が長すぎて、収まっていません。</p> : null}
    </div>
  );
}
