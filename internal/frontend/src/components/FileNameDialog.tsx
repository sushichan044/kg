import { Dialog } from "@base-ui/react/dialog";

import { Modal } from "./Modal";

type FileNameDialogProps = Readonly<{
  open: boolean;
  title: string;
  submitLabel: string;
  // .txt を除いた名前 開いたときに一度だけ読む
  initialName: string;
  error: string | null;
  pending: boolean;
  onSubmit: (name: string) => void;
  onClose: () => void;
}>;

export function FileNameDialog({
  open,
  title,
  submitLabel,
  initialName,
  error,
  pending,
  onSubmit,
  onClose,
}: FileNameDialogProps) {
  return (
    <Modal
      open={open}
      onOpenChange={(nextOpen) => {
        // 名前を変える途中の本文を編集させないよう、終わるまで閉じない
        if (!nextOpen && !pending) onClose();
      }}
      title={title}
      className="file-name-dialog"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const name = new FormData(event.currentTarget).get("name");
          if (typeof name === "string" && !pending) onSubmit(name.trim());
        }}
      >
        <Dialog.Title>{title}</Dialog.Title>
        <input
          name="name"
          aria-label="名前"
          aria-describedby={error === null ? undefined : "file-name-error"}
          aria-invalid={error === null ? undefined : true}
          autoComplete="off"
          defaultValue={initialName}
          required
        />
        {error === null ? null : (
          <p id="file-name-error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <Dialog.Close disabled={pending}>キャンセル</Dialog.Close>
          <button type="submit" className="primary-button" disabled={pending}>
            {submitLabel}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
