import { Dialog } from "@base-ui/react/dialog";
import { Command } from "cmdk";
import { useEffect, useEffectEvent } from "react";
import AddIcon from "~icons/lucide/plus";

import { Modal } from "./Modal";
import type { FilePanelProps } from "./Sidebar";

type FileSwitcherProps = Omit<FilePanelProps, "selectedPath"> &
  Readonly<{
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onCreate: () => void;
  }>;

export function FileSwitcher({ files, onSelect, open, onOpenChange, onCreate }: FileSwitcherProps) {
  const toggle = useEffectEvent(() => {
    onOpenChange(!open);
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        event.key.toLowerCase() !== "k" ||
        !(event.metaKey || event.ctrlKey)
      )
        return;
      event.preventDefault();
      toggle();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="ファイルを開く" className="file-switcher">
      {open ? (
        <Command label="ファイル名を検索" loop>
          <Command.Input placeholder="ファイル名を検索…" aria-label="ファイル名を検索" />
          <Command.List label="ファイルの候補">
            <Command.Empty>一致するファイルがありません</Command.Empty>
            {files.map((file) => (
              <Command.Item
                key={file.id}
                value={file.path}
                onSelect={() => {
                  onSelect(file.path);
                  onOpenChange(false);
                }}
              >
                {file.path}
              </Command.Item>
            ))}
          </Command.List>
          <div className="command-footer">
            <button type="button" className="file-create" onClick={onCreate}>
              <AddIcon aria-hidden="true" /> 新しい原稿
            </button>
            <Dialog.Close className="visually-hidden">閉じる</Dialog.Close>
          </div>
        </Command>
      ) : null}
    </Modal>
  );
}
