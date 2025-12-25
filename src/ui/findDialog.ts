/**
 * 查找对话框组件
 * 在编辑器右上角显示浮动查找框，支持文本搜索、高亮和跳转
 */

import { invoke } from "@tauri-apps/api/core";

interface FindState {
  matches: number[];
  currentIndex: number;
  caseSensitive: boolean;
  searchText: string;
}

// 预览模式下缓存的高亮元素引用
interface HighlightCache {
  marks: HTMLElement[];
  searchText: string;
}

class FindDialog {
  private dialogElement: HTMLDivElement | null = null;
  private inputElement: HTMLInputElement | null = null;
  private countElement: HTMLSpanElement | null = null;
  private state: FindState = {
    matches: [],
    currentIndex: -1,
    caseSensitive: false,
    searchText: "",
  };
  private debounceTimer: number | null = null;
  private highlightCache: HighlightCache | null = null;

  /**
   * 显示查找对话框
   */
  show() {
    console.log("[FindDialog] show() 被调用");
    this.showDialog();
  }

  /**
   * 实际显示对话框的内部方法
   */
  private showDialog() {
    if (this.dialogElement) {
      // 如果已经打开，聚焦到输入框
      console.log("[FindDialog] 对话框已存在，聚焦输入框");
      this.inputElement?.focus();
      this.inputElement?.select();
      return;
    }

    console.log("[FindDialog] 创建新对话框");
    this.createDialog();
    this.inputElement?.focus();
  }

  /**
   * 隐藏查找对话框
   */
  hide() {
    if (this.dialogElement) {
      this.dialogElement.remove();
      this.dialogElement = null;
      this.inputElement = null;
      this.countElement = null;
      this.clearSelection();
      this.clearPreviewHighlights(); // 清除预览模式的高亮
    }
  }

  /**
   * 创建查找对话框 DOM
   */
  private createDialog() {
    const dialog = document.createElement("div");
    dialog.style.cssText = `
      position: absolute;
      top: 10px;
      right: 20px;
      background: #232736;
      border: 1px solid rgba(69, 84, 120, 0.82);
      border-radius: 6px;
      padding: 12px;
      z-index: 1000;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 300px;
      animation: slideDown 0.2s ease-out;
    `;

    // 添加动画
    const style = document.createElement("style");
    style.textContent = `
      @keyframes slideDown {
        from {
          opacity: 0;
          transform: translateY(-10px);
        }
        to {
          opacity: 1;
          transform: translateY(0);
        }
      }
    `;
    document.head.appendChild(style);

    // 第一行：输入框和关闭按钮
    const firstRow = document.createElement("div");
    firstRow.style.cssText = `
      display: flex;
      align-items: center;
      gap: 8px;
    `;

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "查找...";
    input.style.cssText = `
      flex: 1;
      background: #2d3142;
      border: 1px solid rgba(69, 84, 120, 0.82);
      border-radius: 4px;
      padding: 6px 10px;
      color: #dbe3ff;
      font-size: 13px;
      outline: none;
      font-family: inherit;
    `;
    input.addEventListener("input", () => this.onSearchInput());
    input.addEventListener("keydown", (e) => this.onInputKeydown(e));

    const closeBtn = document.createElement("button");
    closeBtn.textContent = "×";
    closeBtn.style.cssText = `
      background: transparent;
      border: none;
      color: #dbe3ff;
      font-size: 20px;
      cursor: pointer;
      padding: 0 6px;
      line-height: 1;
      opacity: 0.7;
    `;
    closeBtn.addEventListener("click", () => this.hide());
    closeBtn.addEventListener("mouseenter", () => (closeBtn.style.opacity = "1"));
    closeBtn.addEventListener("mouseleave", () => (closeBtn.style.opacity = "0.7"));

    firstRow.appendChild(input);
    firstRow.appendChild(closeBtn);

    // 第二行：选项和按钮
    const secondRow = document.createElement("div");
    secondRow.style.cssText = `
      display: flex;
      align-items: center;
      gap: 8px;
      justify-content: space-between;
    `;

    // 大小写敏感选项
    const optionsDiv = document.createElement("div");
    optionsDiv.style.cssText = `
      display: flex;
      align-items: center;
      gap: 6px;
    `;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = "find-case-sensitive";
    checkbox.style.cssText = `
      cursor: pointer;
    `;
    checkbox.addEventListener("change", () => {
      this.state.caseSensitive = checkbox.checked;
      this.onSearchInput();
    });

    const label = document.createElement("label");
    label.htmlFor = "find-case-sensitive";
    label.textContent = "区分大小写";
    label.style.cssText = `
      color: #dbe3ff;
      font-size: 12px;
      cursor: pointer;
      user-select: none;
    `;

    optionsDiv.appendChild(checkbox);
    optionsDiv.appendChild(label);

    // 匹配计数
    const countSpan = document.createElement("span");
    countSpan.style.cssText = `
      color: #8b92b0;
      font-size: 12px;
      min-width: 50px;
      text-align: center;
    `;

    // 导航按钮
    const buttonsDiv = document.createElement("div");
    buttonsDiv.style.cssText = `
      display: flex;
      gap: 4px;
    `;

    const prevBtn = this.createNavButton("↑", "上一个 (Shift+Enter)");
    prevBtn.addEventListener("click", () => this.findPrevious());

    const nextBtn = this.createNavButton("↓", "下一个 (Enter)");
    nextBtn.addEventListener("click", () => this.findNext());

    buttonsDiv.appendChild(prevBtn);
    buttonsDiv.appendChild(nextBtn);

    secondRow.appendChild(optionsDiv);
    secondRow.appendChild(countSpan);
    secondRow.appendChild(buttonsDiv);

    dialog.appendChild(firstRow);
    dialog.appendChild(secondRow);

    // 将对话框添加到 viewer-area 容器，确保在所有视图中都能显示
    const viewerArea = document.getElementById("viewer-area");
    if (viewerArea) {
      viewerArea.style.position = "relative";
      viewerArea.appendChild(dialog);
    } else {
      console.error("找不到 viewer-area 容器，查找对话框无法显示");
      return;
    }

    this.dialogElement = dialog;
    this.inputElement = input;
    this.countElement = countSpan;
  }

  /**
   * 创建导航按钮
   */
  private createNavButton(text: string, title: string): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.textContent = text;
    btn.title = title;
    btn.style.cssText = `
      background: #33406a;
      border: 1px solid rgba(69, 84, 120, 0.82);
      border-radius: 4px;
      color: #dbe3ff;
      cursor: pointer;
      padding: 4px 10px;
      font-size: 14px;
      min-width: 32px;
      transition: background 0.2s;
    `;
    btn.addEventListener("mouseenter", () => (btn.style.background = "#3d4a7a"));
    btn.addEventListener("mouseleave", () => (btn.style.background = "#33406a"));
    return btn;
  }

  /**
   * 输入框按键事件
   */
  private onInputKeydown(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) {
        this.findPrevious();
      } else {
        this.findNext();
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      this.hide();
    }
  }

  /**
   * 搜索输入变化
   */
  private onSearchInput() {
    const searchText = this.inputElement?.value || "";
    this.state.searchText = searchText;

    console.log("[FindDialog] 搜索输入变化", { searchText });

    if (!searchText) {
      this.state.matches = [];
      this.state.currentIndex = -1;
      this.updateCount();
      this.clearSelection();
      this.clearPreviewHighlights();
      return;
    }

    // 添加防抖，避免频繁搜索
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = window.setTimeout(() => {
      this.performSearchDebounced();
    }, 150);
  }

  /**
   * 防抖后执行搜索
   */
  private async performSearchDebounced() {
    await this.performSearch();
    console.log("[FindDialog] 搜索完成，找到匹配", this.state.matches.length);

    if (this.state.matches.length > 0) {
      this.state.currentIndex = 0;
      this.highlightMatch();
    } else {
      this.state.currentIndex = -1;
      this.clearSelection();
      this.clearPreviewHighlights();
    }
    this.updateCount();
  }

  /**
   * 执行搜索，找到所有匹配位置
   */
  private async performSearch() {
    // 检查当前模式
    const previewPane = document.getElementById("markdown-viewer");
    const isPreviewMode = previewPane && !previewPane.classList.contains("hidden") && !previewPane.hasAttribute("hidden");

    if (isPreviewMode) {
      await this.performSearchInPreview();
    } else {
      await this.performSearchInEditor();
    }
  }

  /**
   * 在编辑器中搜索 - 使用 Rust 后端
   */
  private async performSearchInEditor() {
    const editor = document.getElementById("markdown-editor") as HTMLTextAreaElement;
    if (!editor) {
      console.error("[FindDialog] 找不到编辑器元素");
      return;
    }

    const text = editor.value;
    const searchText = this.state.searchText;

    try {
      // 调用 Rust 后端进行搜索
      const matches = await invoke<number[]>("search_text", {
        content: text,
        query: searchText,
        caseSensitive: this.state.caseSensitive,
      });

      this.state.matches = matches;
      console.log("[FindDialog] performSearchInEditor 结果", {
        searchText,
        caseSensitive: this.state.caseSensitive,
        matchCount: matches.length,
        textLength: text.length
      });
    } catch (error) {
      console.error("[FindDialog] Rust 搜索失败", error);
      this.state.matches = [];
    }
  }

  /**
   * 在预览中搜索 - 使用 Rust 后端搜索源文本
   */
  private async performSearchInPreview() {
    const editor = document.getElementById("markdown-editor") as HTMLTextAreaElement;
    if (!editor) {
      console.error("[FindDialog] 找不到编辑器元素");
      return;
    }

    // 预览模式下也搜索源文本，这样更快
    const text = editor.value;
    const searchText = this.state.searchText;

    try {
      const matches = await invoke<number[]>("search_text", {
        content: text,
        query: searchText,
        caseSensitive: this.state.caseSensitive,
      });

      this.state.matches = matches;
      console.log("[FindDialog] performSearchInPreview 结果", {
        searchText,
        caseSensitive: this.state.caseSensitive,
        matchCount: matches.length
      });
    } catch (error) {
      console.error("[FindDialog] Rust 搜索失败", error);
      this.state.matches = [];
    }
  }

  /**
   * 查找下一个
   */
  findNext() {
    if (this.state.matches.length === 0) return;

    this.state.currentIndex = (this.state.currentIndex + 1) % this.state.matches.length;
    this.highlightMatch();
    this.updateCount();
  }

  /**
   * 查找上一个
   */
  findPrevious() {
    if (this.state.matches.length === 0) return;

    this.state.currentIndex =
      (this.state.currentIndex - 1 + this.state.matches.length) % this.state.matches.length;
    this.highlightMatch();
    this.updateCount();
  }

  /**
   * 高亮当前匹配项
   */
  private highlightMatch() {
    if (this.state.currentIndex === -1) {
      console.log("[FindDialog] currentIndex 无效");
      return;
    }

    // 检查是在编辑模式还是预览模式
    const editorPane = document.getElementById("markdown-editor-pane");
    const previewPane = document.getElementById("markdown-viewer");

    const isEditMode = editorPane && !editorPane.classList.contains("hidden") && !editorPane.hasAttribute("hidden");
    const isPreviewMode = previewPane && !previewPane.classList.contains("hidden") && !previewPane.hasAttribute("hidden");

    console.log("[FindDialog] 当前模式", { isEditMode, isPreviewMode });

    if (isEditMode) {
      this.highlightInEditor();
    } else if (isPreviewMode) {
      this.highlightInPreview();
    }
  }

  /**
   * 在编辑器中高亮（编辑模式）
   */
  private highlightInEditor() {
    const editor = document.getElementById("markdown-editor") as HTMLTextAreaElement;
    if (!editor) {
      console.log("[FindDialog] 找不到编辑器");
      return;
    }

    const matchStart = this.state.matches[this.state.currentIndex];
    const matchEnd = matchStart + this.state.searchText.length;

    console.log("[FindDialog] 在编辑器中高亮", {
      currentIndex: this.state.currentIndex,
      totalMatches: this.state.matches.length,
      matchStart,
      matchEnd,
      searchText: this.state.searchText
    });

    // 设置选区
    editor.setSelectionRange(matchStart, matchEnd);

    // 滚动到选中位置
    this.scrollToSelection(editor, matchStart);

    // 聚焦
    editor.focus();
  }

  /**
   * 在预览中高亮（预览模式）
   */
  private highlightInPreview() {
    const previewPane = document.getElementById("markdown-viewer");
    if (!previewPane) {
      console.log("[FindDialog] 找不到预览面板");
      return;
    }

    console.log("[FindDialog] 在预览中高亮", {
      currentIndex: this.state.currentIndex,
      totalMatches: this.state.matches.length,
      searchText: this.state.searchText
    });

    // 检查是否需要重建高亮（搜索词变化时）
    if (!this.highlightCache || this.highlightCache.searchText !== this.state.searchText) {
      // 清除旧的高亮
      this.clearPreviewHighlights();

      // 添加样式
      this.ensureHighlightStyles();

      // 创建所有高亮元素并缓存
      this.createAllHighlights(previewPane);
    }

    // 更新当前高亮项的样式
    this.updateCurrentHighlight();
  }

  /**
   * 确保高亮样式已添加
   */
  private ensureHighlightStyles() {
    if (document.getElementById("find-dialog-highlight-style")) {
      return;
    }

    const style = document.createElement("style");
    style.id = "find-dialog-highlight-style";
    style.textContent = `
      .find-dialog-highlight {
        background-color: #ffd70080 !important;
        border-radius: 2px;
      }
      .find-dialog-highlight-current {
        background-color: #ff8c0080 !important;
        border-radius: 2px;
        outline: 2px solid #ff8c00;
      }
    `;
    document.head.appendChild(style);
  }

  /**
   * 创建所有高亮元素并缓存引用
   */
  private createAllHighlights(container: HTMLElement) {
    const walker = document.createTreeWalker(
      container,
      NodeFilter.SHOW_TEXT,
      null
    );

    const nodesToReplace: { node: Text; parent: Node }[] = [];
    let node: Text | null;

    while ((node = walker.nextNode() as Text)) {
      if (node.nodeValue) {
        nodesToReplace.push({ node, parent: node.parentNode! });
      }
    }

    const marks: HTMLElement[] = [];
    const searchText = this.state.searchText;
    const caseSensitive = this.state.caseSensitive;

    // 处理每个文本节点
    for (const { node, parent } of nodesToReplace) {
      const text = node.nodeValue || "";
      const fragment = document.createDocumentFragment();
      let lastIndex = 0;
      let searchIn = text;
      let searchFor = searchText;

      if (!caseSensitive) {
        searchIn = text.toLowerCase();
        searchFor = searchText.toLowerCase();
      }

      let index = 0;
      while ((index = searchIn.indexOf(searchFor, lastIndex)) !== -1) {
        // 添加匹配前的文本
        if (index > lastIndex) {
          fragment.appendChild(document.createTextNode(text.substring(lastIndex, index)));
        }

        // 创建高亮的 mark
        const mark = document.createElement("mark");
        mark.textContent = text.substring(index, index + searchText.length);
        mark.className = "find-dialog-highlight";
        marks.push(mark);

        fragment.appendChild(mark);
        lastIndex = index + searchText.length;
        index = lastIndex;
      }

      // 添加剩余的文本
      if (lastIndex < text.length) {
        fragment.appendChild(document.createTextNode(text.substring(lastIndex)));
      }

      // 如果有匹配项，替换原节点
      if (lastIndex > 0) {
        parent.replaceChild(fragment, node);
      }
    }

    // 缓存引用
    this.highlightCache = {
      marks,
      searchText: this.state.searchText
    };

    console.log("[FindDialog] 创建高亮缓存", { markCount: marks.length });
  }

  /**
   * 更新当前高亮项的样式（不重建 DOM）
   */
  private updateCurrentHighlight() {
    if (!this.highlightCache) return;

    const { marks } = this.highlightCache;
    const currentIndex = this.state.currentIndex;

    // 更新所有 mark 的样式
    for (let i = 0; i < marks.length; i++) {
      if (i === currentIndex) {
        marks[i].className = "find-dialog-highlight-current";
        // 滚动到当前项
        marks[i].scrollIntoView({ behavior: "smooth", block: "center" });
      } else {
        marks[i].className = "find-dialog-highlight";
      }
    }
  }

  /**
   * 清除预览模式的高亮
   */
  private clearPreviewHighlights() {
    // 清除缓存
    this.highlightCache = null;

    // 移除样式
    const style = document.getElementById("find-dialog-highlight-style");
    if (style) {
      style.remove();
    }

    // 移除所有高亮标记
    const previewPane = document.getElementById("markdown-viewer");
    if (previewPane) {
      const highlights = previewPane.querySelectorAll(".find-dialog-highlight, .find-dialog-highlight-current");
      highlights.forEach((mark) => {
        const parent = mark.parentNode;
        if (parent) {
          parent.replaceChild(document.createTextNode(mark.textContent || ""), mark);
          parent.normalize(); // 合并相邻的文本节点
        }
      });
    }
  }

  /**
   * 滚动到选中位置
   */
  private scrollToSelection(editor: HTMLTextAreaElement, position: number) {
    // 计算到匹配位置的行数
    const text = editor.value.substring(0, position);
    const lines = text.split("\n");
    const lineNumber = lines.length - 1;

    // 获取行高
    const style = window.getComputedStyle(editor);
    const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2 || 20;

    // 计算滚动位置
    const scrollPosition = lineNumber * lineHeight;
    const editorHeight = editor.clientHeight;

    // 将匹配项滚动到视图中心
    const targetScroll = Math.max(0, scrollPosition - editorHeight / 2);

    console.log("[FindDialog] 滚动信息", {
      lineNumber,
      lineHeight,
      scrollPosition,
      editorHeight,
      targetScroll,
      currentScrollTop: editor.scrollTop
    });

    editor.scrollTop = targetScroll;
  }

  /**
   * 清除选择
   */
  private clearSelection() {
    const editor = document.getElementById("markdown-editor") as HTMLTextAreaElement;
    if (editor) {
      editor.setSelectionRange(editor.selectionStart, editor.selectionStart);
    }
  }

  /**
   * 更新匹配计数显示
   */
  private updateCount() {
    if (!this.countElement) return;

    if (this.state.matches.length === 0) {
      this.countElement.textContent = this.state.searchText ? "无匹配" : "";
    } else {
      this.countElement.textContent = `${this.state.currentIndex + 1}/${this.state.matches.length}`;
    }
  }
}

// 导出单例实例
export const findDialog = new FindDialog();
