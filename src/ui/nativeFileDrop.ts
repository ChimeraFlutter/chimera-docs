import type { DragDropEvent } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";

export class NativeFileDrop {
  private unlisteners: Array<() => void> = [];

  constructor(
    private overlay: HTMLElement,
    private onPaths: (paths: string[]) => Promise<void>,
    private notify: (message: string) => void,
  ) {
    this.init().catch((error) => {
      console.error("注册文件拖放事件失败", error);
    });
    window.addEventListener("beforeunload", () => this.dispose());
  }

  private async init() {
    const appWindow = getCurrentWindow();
    this.unlisteners.push(
      await appWindow.onDragDropEvent(async (event) => {
        await this.handleEvent(event.payload);
      }),
    );
  }

  private async handleEvent(event: DragDropEvent) {
    switch (event.type) {
      case "enter": {
        if (event.paths.length > 0) {
          this.show();
        }
        break;
      }
      case "leave": {
        this.hide();
        break;
      }
      case "drop": {
        this.hide();
        const paths = Array.isArray(event.paths) ? event.paths : [];
        if (paths.length === 0) {
          this.notify("未能识别拖放的文件路径");
          return;
        }
        try {
          await this.onPaths(paths);
        } catch (error) {
          console.error(error);
          this.notify("处理拖放的文件时出现错误");
        }
        break;
      }
      default:
        break;
    }
  }

  private show() {
    this.overlay.classList.add("visible");
    this.overlay.setAttribute("aria-hidden", "false");
  }

  private hide() {
    this.overlay.classList.remove("visible");
    this.overlay.setAttribute("aria-hidden", "true");
  }

  private dispose() {
    for (const unlisten of this.unlisteners) {
      try {
        unlisten();
      } catch (error) {
        console.error("移除文件拖放监听失败", error);
      }
    }
    this.unlisteners = [];
  }
}
