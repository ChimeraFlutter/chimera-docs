import type { Services } from "./setupServices";
import { toggleLogViewer } from "../ui/logViewer";
import type { Notification } from "../ui/notification";
import { findDialog } from "../ui/findDialog";
import { quickOpenDialog } from "../ui/quickOpenDialog";

export function setupKeyboardShortcuts(services: Services, notifier: Notification) {
  // 双击 Shift 检测
  let lastShiftTime = 0;
  const doubleShiftDelay = 300; // 300ms 内双击 Shift

  document.addEventListener("keydown", async (event) => {
    if (event.defaultPrevented) {
      return;
    }

    // 检测双击 Shift
    if (event.key === "Shift") {
      const now = Date.now();
      if (now - lastShiftTime < doubleShiftDelay) {
        event.preventDefault();
        await quickOpenDialog.show();
        lastShiftTime = 0; // 重置
        return;
      }
      lastShiftTime = now;
    }

    // F5: 刷新文件树
    if (event.key === "F5") {
      event.preventDefault();
      await services.explorer.refreshWorkspace();
      notifier.show("文件树已刷新");
      return;
    }

    // Ctrl/Cmd + S: 保存文件
    const isSaveKey = (event.key === "s" || event.key === "S") && (event.metaKey || event.ctrlKey);
    if (isSaveKey) {
      event.preventDefault();
      await services.fileViewer.save();
      return;
    }

    // Ctrl/Cmd + L: 打开日志查看器
    const isLogKey = (event.key === "l" || event.key === "L") && (event.metaKey || event.ctrlKey);
    if (isLogKey) {
      event.preventDefault();
      toggleLogViewer();
      return;
    }

    // Alt + L: 定位到当前文件
    const isRevealKey = (event.key === "l" || event.key === "L") && event.altKey && !event.metaKey && !event.ctrlKey;
    if (isRevealKey) {
      event.preventDefault();
      const active = services.tabManager.getActive();
      if (!active) {
        notifier.show("当前无打开的文件");
        return;
      }
      const success = await services.explorer.revealInExplorer(active.entry.path);
      if (success) {
        notifier.show(`已定位到：${active.entry.name}`);
      } else {
        notifier.show(`无法在资源管理器中定位：${active.entry.name}`);
      }
      return;
    }

    // Ctrl/Cmd + F: 打开查找对话框
    const isFindKey = (event.key === "f" || event.key === "F") && (event.metaKey || event.ctrlKey);
    if (isFindKey) {
      console.log("[Keyboard] Ctrl+F 被按下，调用 findDialog.show()");
      event.preventDefault();
      findDialog.show();
      return;
    }

    // F3 或 Ctrl/Cmd + G: 查找下一个
    const isFindNextKey =
      event.key === "F3" ||
      ((event.key === "g" || event.key === "G") && (event.metaKey || event.ctrlKey) && !event.shiftKey);
    if (isFindNextKey) {
      event.preventDefault();
      findDialog.findNext();
      return;
    }

    // Shift + F3 或 Ctrl/Cmd + Shift + G: 查找上一个
    const isFindPreviousKey =
      (event.key === "F3" && event.shiftKey) ||
      ((event.key === "g" || event.key === "G") && (event.metaKey || event.ctrlKey) && event.shiftKey);
    if (isFindPreviousKey) {
      event.preventDefault();
      findDialog.findPrevious();
      return;
    }

    // F12: 打开开发者工具（在生产构建中）
    if (event.key === "F12" && !import.meta.env.DEV) {
      event.preventDefault();
      // 尝试打开开发者工具
      try {
        (window as any).__TAURI_INVOKE__("tauri", {
          __tauriModule: "Window",
          message: {
            cmd: "toggleDevtools",
            data: {
              label: "main"
            }
          }
        });
      } catch (error) {
        console.error("无法打开开发者工具:", error);
      }
    }

    // w: 选中鼠标下方的单词
    if (event.key === "w" || event.key === "W") {
      // 不使用修饰键
      if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        const success = services.fileViewer.selectWordAtMouse();
        if (success) {
          event.preventDefault();
        }
      }
    }

    // c: 复制文件路径和行号
    if (event.key === "c" || event.key === "C") {
      // 不使用修饰键
      if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        const success = services.fileViewer.copyFilePathAndLine();
        if (success) {
          event.preventDefault();
        }
      }
    }
  });
}
