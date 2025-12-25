/**
 * 文件查看器的右键菜单
 * 用于在查看 .log、.txt 等文本文件时，从指定行开始在新标签页中查看
 */

import { invoke } from "@tauri-apps/api/core";
import type { FsEntry } from "../core/types";

export interface FileViewerContextMenuDeps {
  openFileEntry: (entry: FsEntry) => Promise<void>;
  notify: (message: string) => void;
  getCurrentFilePath: () => string | null;
  getWorkspaceRoot: () => string | null;
}

export class FileViewerContextMenu {
  private element: HTMLDivElement;
  private visible = false;
  private currentLineNumber: number = 0;

  constructor(private deps: FileViewerContextMenuDeps) {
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
      // 保存行号，因为 hide() 会重置它
      const lineNumber = this.currentLineNumber;

      this.hide();

      console.log(`[FileViewerContextMenu] Opening from line ${lineNumber}`);

      // 1. 获取当前文件路径
      const currentFilePath = this.deps.getCurrentFilePath();
      if (!currentFilePath) {
        this.deps.notify("无法获取当前文件路径");
        return;
      }

      // 2. 获取工作区根目录（用于构建临时文件目录）
      const workspaceRoot = this.deps.getWorkspaceRoot() || await this.inferWorkspaceRoot(currentFilePath);
      const tempDir = `${workspaceRoot}/.xdoc/temp`;

      // 3. 使用 Rust 命令创建临时文件
      console.log(`[FileViewerContextMenu] lineNumber =`, lineNumber);
      console.log(`[FileViewerContextMenu] Calling create_temp_log_from_line with:`, {
        sourcePath: currentFilePath,
        fromLine: lineNumber,
        tempDir: tempDir,
      });

      const tempFilePath = await invoke<string>("create_temp_log_from_line", {
        sourcePath: currentFilePath,
        fromLine: lineNumber,
        tempDir: tempDir,
      });

      console.log(`[FileViewerContextMenu] Created temp file: ${tempFilePath}`);

      // 4. 构建文件条目
      const tempFileName = tempFilePath.split("/").pop() || tempFilePath.split("\\").pop() || "temp.log";
      const entry: FsEntry = {
        name: tempFileName,
        path: tempFilePath,
        kind: "file",
      };

      // 5. 在新标签页中打开临时文件
      await this.deps.openFileEntry(entry);

      this.deps.notify(`已在新标签页中打开（从第 ${lineNumber + 1} 行开始）`);
    } catch (error) {
      console.error("[FileViewerContextMenu] Failed to open file from line:", error);
      this.deps.notify(`打开文件失败: ${String(error)}`);
    }
  }

  /**
   * 推断工作区根目录
   */
  private async inferWorkspaceRoot(filePath: string): Promise<string> {
    // 尝试从 localStorage 获取工作区根目录
    const workspaceRoot = localStorage.getItem("workspace-root");
    if (workspaceRoot) {
      return workspaceRoot;
    }

    // 如果文件路径包含 .xdoc，使用其父目录
    const parts = filePath.split("/");
    const xdocIndex = parts.lastIndexOf(".xdoc");
    if (xdocIndex !== -1) {
      return parts.slice(0, xdocIndex).join("/");
    }

    // 默认使用文件的父目录
    return parts.slice(0, -1).join("/");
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
