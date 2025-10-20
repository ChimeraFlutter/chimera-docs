import type { Notification } from "./notification";

interface CopyOptions {
  success: string;
  empty?: string;
  fail?: string;
  hint?: string;
}

export function bindCopyablePath(
  element: HTMLElement | null,
  getValue: () => string | null,
  notifier: Notification,
  options: CopyOptions = { success: "已复制" },
  writeClipboard: (value: string) => Promise<void>,
) {
  if (!element) {
    return;
  }

  const { success, empty = "没有可复制的内容", fail = "复制失败，请重试", hint = "点击复制路径" } = options;

  if (!element.hasAttribute("tabindex")) {
    element.tabIndex = 0;
  }
  element.setAttribute("role", "button");
  element.setAttribute("aria-label", hint);
  if (!element.getAttribute("title")) {
    element.setAttribute("title", hint);
  }
  element.classList.add("copyable-path");

  const copyHandler = async () => {
    const valueFromGetter = getValue();
    const text = (valueFromGetter ?? element.textContent ?? "").trim();
    if (!text || text === "未选择" || text === "未打开文件") {
      notifier.show(empty);
      return;
    }
    try {
      await writeClipboard(text);
      notifier.show(success);
    } catch (error) {
      console.error("复制到剪贴板失败", error);
      notifier.show(fail);
    }
  };

  element.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    void copyHandler();
  });

  element.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      void copyHandler();
    }
  });
}
