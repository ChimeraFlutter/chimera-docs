import type { FsEntry } from "../../core/types";

export type CopyPathKind = "absolute" | "fileName" | "relative";

export interface CopyPathMenuOptions {
  notify: (message: string) => void;
  copyToClipboard: (value: string) => Promise<void>;
  resolveRelativePath: (path: string) => string | null;
}

export interface CopyPathItems {
  absolute: { button: HTMLButtonElement; detail: HTMLElement };
  fileName: { button: HTMLButtonElement; detail: HTMLElement };
  relative: { button: HTMLButtonElement; detail: HTMLElement };
}

export function initCopyPathHandlers(
  items: CopyPathItems,
  getEntry: () => FsEntry | null,
  options: CopyPathMenuOptions,
  onAfterCopy?: () => void,
) {
  const { notify, copyToClipboard, resolveRelativePath } = options;

  const copy = async (value: string | null, successMessage: string) => {
    if (!value) {
      notify("没有可复制的内容");
      onAfterCopy?.();
      return;
    }
    try {
      await copyToClipboard(value);
      notify(successMessage);
    } catch (error) {
      console.error("复制到剪贴板失败", error);
      notify("复制失败，请重试");
    }
    onAfterCopy?.();
  };

  items.absolute.button.addEventListener("click", () => {
    const entry = getEntry();
    void copy(entry?.path ?? null, "已复制绝对路径");
  });

  items.fileName.button.addEventListener("click", () => {
    const entry = getEntry();
    void copy(entry?.name ?? null, "已复制文件名");
  });

  items.relative.button.addEventListener("click", () => {
    const entry = getEntry();
    const value = entry ? resolveRelativePath(entry.path) : null;
    void copy(value, "已复制工作区相对路径");
  });
}

export function updateCopyPathItems(items: CopyPathItems, entry: FsEntry, resolveRelativePath: (path: string) => string | null) {
  items.absolute.detail.textContent = entry.path;
  items.fileName.detail.textContent = entry.name;
  const relative = resolveRelativePath(entry.path);
  if (relative === null) {
    items.relative.detail.textContent = "未选择工作区";
    items.relative.button.disabled = true;
  } else {
    items.relative.detail.textContent = relative;
    items.relative.button.disabled = false;
  }
}
