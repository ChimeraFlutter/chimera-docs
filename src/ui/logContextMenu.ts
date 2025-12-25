/**
 * 日志查看器的右键菜单
 * 提供从选中行开始在新标签页中查看日志的功能
 */

import { invoke } from "@tauri-apps/api/core";
import type { FsEntry } from "../core/types";

export interface LogContextMenuDeps {
  openFileEntry: (entry: FsEntry) => Promise<void>;
  notify: (message: string) => void;
}

export class LogContextMenu {
  private element: HTMLDivElement;
  private visible = false;
  private currentLineNumber: number = 0;

  constructor(private deps: LogContextMenuDeps) {
    this.element = document.createElement("div");
    this.element.className = "tab-context-menu"; // 复用已有的样式
    this.element.setAttribute("role", "menu");
    this.element.dataset.visible = "false";
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="tab-context-group">
        <button type="button" class="tab-context-item" data-action="open-from-line">
          <span class="tab-context-primary">在新标签页中打开（从此行开始）</span>
        </button>
      </div>
    `;
    document.body.appendChild(this.element);

    this.bindEvents();
  }

  /**
   * 打开上下文菜单
   */
  open(lineNumber: number, event: MouseEvent) {
    this.currentLineNumber = lineNumber;

    this.element.style.visibility = "hidden";
    this.element.hidden = false;
    this.position(event.clientX, event.clientY);
    this.setVisible(true);
  }

  /**
   * 隐藏上下文菜单
   */
  hide() {
    if (!this.visible) {
      return;
    }
    this.setVisible(false);
    this.currentLineNumber = 0;
  }

  private bindEvents() {
    const openFromLineBtn = this.element.querySelector<HTMLButtonElement>(
      '[data-action="open-from-line"]'
    );

    openFromLineBtn?.addEventListener("click", () => {
      void this.handleOpenFromLine();
    });

    // 阻止菜单内的事件冒泡
    this.element.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
    });

    this.element.addEventListener("contextmenu", (event) => {
      event.preventDefault();
    });

    // 点击外部关闭菜单
    document.addEventListener("pointerdown", (event) => {
      if (!this.visible) {
        return;
      }
      if (!this.element.contains(event.target as Node)) {
        this.hide();
      }
    });

    // Escape 键关闭菜单
    document.addEventListener("keydown", (event) => {
      if (!this.visible) {
        return;
      }
      if (event.key === "Escape") {
        this.hide();
      }
    });

    // 窗口失焦、调整大小、滚动时关闭菜单
    window.addEventListener("blur", () => this.hide());
    window.addEventListener("resize", () => this.hide());
    window.addEventListener("scroll", () => this.hide(), true);
  }

  /**
   * 处理"在新标签页中打开（从此行开始）"操作
   */
  private async handleOpenFromLine() {
    try {
      this.hide();

      // 1. 获取日志文件路径
      const logFilePath = await invoke<string>("get_log_file_path_for_frontend");

      // 2. 获取工作区根目录（用于构建临时文件目录）
      const workspaceRoot = await this.getWorkspaceRoot();
      const tempDir = `${workspaceRoot}/.xdoc/temp`;

      // 3. 使用 Rust 命令创建临时日志文件
      const tempFilePath = await invoke<string>("create_temp_log_from_line", {
        sourcePath: logFilePath,
        fromLine: this.currentLineNumber,
        tempDir: tempDir,
      });

      console.log(`[LogContextMenu] Created temp log file: ${tempFilePath}`);

      // 4. 构建文件条目
      const tempFileName = tempFilePath.split("/").pop() || tempFilePath.split("\\").pop() || "temp.log";
      const entry: FsEntry = {
        name: tempFileName,
        path: tempFilePath,
        kind: "file",
      };

      // 5. 在新标签页中打开临时文件
      await this.deps.openFileEntry(entry);

      this.deps.notify(`已在新标签页中打开日志（从第 ${this.currentLineNumber + 1} 行开始）`);
    } catch (error) {
      console.error("[LogContextMenu] Failed to open log from line:", error);
      this.deps.notify(`打开日志失败: ${String(error)}`);
    }
  }

  /**
   * 获取工作区根目录
   */
  private async getWorkspaceRoot(): Promise<string> {
    // 尝试从 localStorage 获取工作区根目录
    const workspaceRoot = localStorage.getItem("workspace-root");
    if (workspaceRoot) {
      return workspaceRoot;
    }

    // 如果没有工作区，使用日志目录的父目录
    const logFilePath = await invoke<string>("get_log_file_path_for_frontend");
    const parts = logFilePath.split("/");
    const xdocIndex = parts.lastIndexOf(".xdoc");
    if (xdocIndex !== -1) {
      return parts.slice(0, xdocIndex).join("/");
    }

    // 默认使用日志文件的父目录的父目录
    return parts.slice(0, -2).join("/");
  }

  /**
   * 设置菜单可见性
   */
  private setVisible(visible: boolean) {
    this.visible = visible;
    this.element.dataset.visible = visible ? "true" : "false";
    this.element.hidden = !visible;
    this.element.style.visibility = visible ? "visible" : "hidden";
    this.element.setAttribute("aria-hidden", visible ? "false" : "true");
  }

  /**
   * 定位菜单位置
   */
  private position(x: number, y: number) {
    const margin = 8;
    const { innerWidth, innerHeight } = window;

    // 先设置初始位置以获取元素尺寸
    this.element.style.left = `${x}px`;
    this.element.style.top = `${y}px`;

    const rect = this.element.getBoundingClientRect();
    let posX = x;
    let posY = y;

    // 确保菜单不会超出屏幕右边界
    if (posX + rect.width + margin > innerWidth) {
      posX = Math.max(margin, innerWidth - rect.width - margin);
    }

    // 确保菜单不会超出屏幕下边界
    if (posY + rect.height + margin > innerHeight) {
      posY = Math.max(margin, innerHeight - rect.height - margin);
    }

    this.element.style.left = `${posX}px`;
    this.element.style.top = `${posY}px`;
  }
}
