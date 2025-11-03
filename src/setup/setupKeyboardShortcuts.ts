import type { Services } from "./setupServices";
import { toggleLogViewer } from "../ui/logViewer";

export function setupKeyboardShortcuts(services: Services) {
  document.addEventListener("keydown", async (event) => {
    if (event.defaultPrevented) {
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
  });
}
