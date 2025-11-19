/**
 * 快速打开对话框组件
 * 类似 Android Studio 的双击 Shift 功能，可以快速搜索并打开文件/文件夹
 */

import { invoke } from "@tauri-apps/api/core";
import type { FsEntry } from "../core/types";

interface QuickOpenItem {
  entry: FsEntry;
  relativePath: string;
  score: number;
}

class QuickOpenDialog {
  private dialogElement: HTMLDivElement | null = null;
  private inputElement: HTMLInputElement | null = null;
  private resultsElement: HTMLDivElement | null = null;
  private items: QuickOpenItem[] = [];
  private filteredItems: QuickOpenItem[] = [];
  private selectedIndex: number = 0;
  private workspaceRoot: string | null = null;
  private onSelectCallback: ((entry: FsEntry) => void) | null = null;

  /**
   * 设置工作区根目录
   */
  setWorkspaceRoot(root: string | null) {
    this.workspaceRoot = root;
  }

  /**
   * 设置选择回调
   */
  setOnSelect(callback: (entry: FsEntry) => void) {
    this.onSelectCallback = callback;
  }

  /**
   * 显示快速打开对话框
   */
  async show() {
    if (!this.workspaceRoot) {
      console.warn("[QuickOpenDialog] 未设置工作区根目录");
      return;
    }

    if (this.dialogElement) {
      // 如果已经打开，聚焦到输入框
      this.inputElement?.focus();
      this.inputElement?.select();
      return;
    }

    // 加载所有文件
    await this.loadAllFiles();

    // 创建对话框
    this.createDialog();
    this.inputElement?.focus();
  }

  /**
   * 隐藏对话框
   */
  hide() {
    if (this.dialogElement) {
      this.dialogElement.remove();
      this.dialogElement = null;
      this.inputElement = null;
      this.resultsElement = null;
      this.items = [];
      this.filteredItems = [];
      this.selectedIndex = 0;
    }
  }

  /**
   * 加载工作区中的所有文件和文件夹
   */
  private async loadAllFiles() {
    if (!this.workspaceRoot) return;

    try {
      const allEntries = await invoke<FsEntry[]>("scan_workspace", {
        root: this.workspaceRoot,
      });

      this.items = allEntries.map((entry) => ({
        entry,
        relativePath: entry.path.replace(this.workspaceRoot!, "").replace(/^[\/\\]/, ""),
        score: 0,
      }));

      this.filteredItems = [...this.items];
    } catch (error) {
      console.error("[QuickOpenDialog] 加载文件列表失败:", error);
      this.items = [];
      this.filteredItems = [];
    }
  }

  /**
   * 创建对话框 DOM
   */
  private createDialog() {
    const overlay = document.createElement("div");
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.5);
      z-index: 2000;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      padding-top: 120px;
      animation: fadeIn 0.15s ease-out;
    `;

    const dialog = document.createElement("div");
    dialog.style.cssText = `
      background: #232736;
      border: 1px solid rgba(69, 84, 120, 0.82);
      border-radius: 8px;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
      width: 600px;
      max-height: 500px;
      display: flex;
      flex-direction: column;
      animation: slideDown 0.2s ease-out;
    `;

    // 搜索输入框
    const inputContainer = document.createElement("div");
    inputContainer.style.cssText = `
      padding: 16px;
      border-bottom: 1px solid rgba(69, 84, 120, 0.4);
    `;

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "搜索文件或文件夹...";
    input.style.cssText = `
      width: 100%;
      background: #1a1e2e;
      border: 1px solid rgba(69, 84, 120, 0.6);
      border-radius: 4px;
      padding: 10px 12px;
      color: #c8d0e0;
      font-size: 14px;
      outline: none;
      font-family: inherit;
    `;

    inputContainer.appendChild(input);

    // 结果列表
    const results = document.createElement("div");
    results.style.cssText = `
      overflow-y: auto;
      max-height: 400px;
      padding: 8px 0;
    `;

    dialog.appendChild(inputContainer);
    dialog.appendChild(results);
    overlay.appendChild(dialog);

    // 添加动画样式
    const style = document.createElement("style");
    style.textContent = `
      @keyframes fadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      @keyframes slideDown {
        from {
          opacity: 0;
          transform: translateY(-20px);
        }
        to {
          opacity: 1;
          transform: translateY(0);
        }
      }
      .quick-open-item {
        padding: 10px 16px;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 10px;
        color: #c8d0e0;
        font-size: 13px;
        transition: background 0.1s;
      }
      .quick-open-item:hover {
        background: rgba(69, 84, 120, 0.3);
      }
      .quick-open-item.selected {
        background: rgba(69, 84, 120, 0.5);
      }
      .quick-open-item-icon {
        font-size: 16px;
        flex-shrink: 0;
      }
      .quick-open-item-content {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .quick-open-item-name {
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .quick-open-item-path {
        font-size: 11px;
        color: #8892a6;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .quick-open-item-match {
        background: rgba(255, 193, 7, 0.3);
        color: #ffc107;
        font-weight: 600;
      }
    `;
    document.head.appendChild(style);

    document.body.appendChild(overlay);

    this.dialogElement = overlay;
    this.inputElement = input;
    this.resultsElement = results;

    // 绑定事件
    this.bindEvents(overlay, input, results);

    // 初始渲染所有项目
    this.renderResults();
  }

  /**
   * 绑定事件
   */
  private bindEvents(overlay: HTMLElement, input: HTMLInputElement, results: HTMLElement) {
    // 输入事件
    input.addEventListener("input", () => {
      this.handleSearch(input.value);
    });

    // 键盘事件
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.hide();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        this.selectNext();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        this.selectPrevious();
      } else if (event.key === "Enter") {
        event.preventDefault();
        this.selectCurrent();
      }
    });

    // 点击遮罩关闭
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        this.hide();
      }
    });

    // 点击项目选择
    results.addEventListener("click", (event) => {
      const target = event.target as HTMLElement;
      const item = target.closest(".quick-open-item") as HTMLElement;
      if (item && item.dataset.index) {
        const index = parseInt(item.dataset.index, 10);
        this.selectedIndex = index;
        this.selectCurrent();
      }
    });
  }

  /**
   * 处理搜索
   */
  private handleSearch(query: string) {
    if (!query.trim()) {
      this.filteredItems = [...this.items];
      this.selectedIndex = 0;
      this.renderResults();
      return;
    }

    const lowerQuery = query.toLowerCase();

    // 简单的模糊匹配和评分
    this.filteredItems = this.items
      .map((item) => {
        const name = item.entry.name.toLowerCase();
        const path = item.relativePath.toLowerCase();

        // 完全匹配名称
        if (name === lowerQuery) {
          return { ...item, score: 1000 };
        }

        // 名称开头匹配
        if (name.startsWith(lowerQuery)) {
          return { ...item, score: 900 };
        }

        // 名称包含
        if (name.includes(lowerQuery)) {
          return { ...item, score: 800 };
        }

        // 路径包含
        if (path.includes(lowerQuery)) {
          return { ...item, score: 500 };
        }

        // 模糊匹配（首字母）
        const fuzzyScore = this.fuzzyMatch(name, lowerQuery);
        if (fuzzyScore > 0) {
          return { ...item, score: fuzzyScore };
        }

        return null;
      })
      .filter((item): item is QuickOpenItem => item !== null)
      .sort((a, b) => {
        // 先按分数降序
        if (b.score !== a.score) {
          return b.score - a.score;
        }
        // 分数相同时，文件夹优先
        if (a.entry.kind !== b.entry.kind) {
          return a.entry.kind === "directory" ? -1 : 1;
        }
        // 最后按名称排序
        return a.entry.name.localeCompare(b.entry.name);
      })
      .slice(0, 50); // 限制显示 50 个结果

    this.selectedIndex = 0;
    this.renderResults();
  }

  /**
   * 简单的模糊匹配算法
   */
  private fuzzyMatch(text: string, pattern: string): number {
    let score = 0;
    let patternIndex = 0;
    let lastMatchIndex = -1;

    for (let i = 0; i < text.length && patternIndex < pattern.length; i++) {
      if (text[i] === pattern[patternIndex]) {
        score += 10;

        // 连续匹配加分
        if (lastMatchIndex === i - 1) {
          score += 5;
        }

        // 单词开头匹配加分
        if (i === 0 || text[i - 1] === "/" || text[i - 1] === "_" || text[i - 1] === "-") {
          score += 15;
        }

        lastMatchIndex = i;
        patternIndex++;
      }
    }

    // 必须完全匹配所有字符
    return patternIndex === pattern.length ? score : 0;
  }

  /**
   * 渲染结果列表
   */
  private renderResults() {
    if (!this.resultsElement) return;

    if (this.filteredItems.length === 0) {
      this.resultsElement.innerHTML = `
        <div style="padding: 40px; text-align: center; color: #8892a6;">
          未找到匹配项
        </div>
      `;
      return;
    }

    const query = this.inputElement?.value.toLowerCase() || "";

    this.resultsElement.innerHTML = this.filteredItems
      .map((item, index) => {
        const icon = item.entry.kind === "directory" ? "📁" : this.getFileIcon(item.entry.name);
        const name = this.highlightMatch(item.entry.name, query);
        const path = this.highlightMatch(item.relativePath, query);
        const selected = index === this.selectedIndex ? "selected" : "";

        return `
          <div class="quick-open-item ${selected}" data-index="${index}">
            <span class="quick-open-item-icon">${icon}</span>
            <div class="quick-open-item-content">
              <div class="quick-open-item-name">${name}</div>
              <div class="quick-open-item-path">${path}</div>
            </div>
          </div>
        `;
      })
      .join("");

    // 确保选中项可见
    this.scrollToSelected();
  }

  /**
   * 高亮匹配的文本
   */
  private highlightMatch(text: string, query: string): string {
    if (!query) return this.escapeHtml(text);

    const index = text.toLowerCase().indexOf(query);
    if (index === -1) return this.escapeHtml(text);

    const before = this.escapeHtml(text.substring(0, index));
    const match = this.escapeHtml(text.substring(index, index + query.length));
    const after = this.escapeHtml(text.substring(index + query.length));

    return `${before}<span class="quick-open-item-match">${match}</span>${after}`;
  }

  /**
   * HTML 转义
   */
  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * 获取文件图标
   */
  private getFileIcon(filename: string): string {
    const ext = filename.split(".").pop()?.toLowerCase();

    const iconMap: Record<string, string> = {
      md: "📝",
      txt: "📄",
      json: "📋",
      js: "📜",
      ts: "📘",
      jsx: "⚛️",
      tsx: "⚛️",
      css: "🎨",
      html: "🌐",
      svg: "🖼️",
      png: "🖼️",
      jpg: "🖼️",
      jpeg: "🖼️",
      gif: "🖼️",
      pdf: "📕",
    };

    return iconMap[ext || ""] || "📄";
  }

  /**
   * 选择下一项
   */
  private selectNext() {
    if (this.filteredItems.length === 0) return;

    this.selectedIndex = (this.selectedIndex + 1) % this.filteredItems.length;
    this.renderResults();
  }

  /**
   * 选择上一项
   */
  private selectPrevious() {
    if (this.filteredItems.length === 0) return;

    this.selectedIndex = (this.selectedIndex - 1 + this.filteredItems.length) % this.filteredItems.length;
    this.renderResults();
  }

  /**
   * 滚动到选中项
   */
  private scrollToSelected() {
    if (!this.resultsElement) return;

    const selectedElement = this.resultsElement.querySelector(".quick-open-item.selected");
    if (selectedElement) {
      selectedElement.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  /**
   * 选择当前项
   */
  private selectCurrent() {
    if (this.filteredItems.length === 0) return;

    const item = this.filteredItems[this.selectedIndex];
    if (item && this.onSelectCallback) {
      this.onSelectCallback(item.entry);
      this.hide();
    }
  }
}

// 导出单例
export const quickOpenDialog = new QuickOpenDialog();
