import { classNames } from "./class-names";

type FileNameButtonProps = Readonly<{
  path: string;
  children: string;
  className?: string;
  onClick: () => void;
}>;

/**
 * 開いている原稿の名前 押すと名前を変えられる
 */
export function FileNameButton({ path, children, className, onClick }: FileNameButtonProps) {
  return (
    <button
      type="button"
      className={classNames("file-name-button", className)}
      title={`${path}（押して名前を変える）`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
