import { invoke } from "@tauri-apps/api/core";
import type {
  FsEntry,
  MarkdownViewMode,
  SvgViewportState,
  ViewerMode,
  ViewerState,
} from "../core/types";
import { SvgViewport } from "./svgViewport";
import { StatusBar } from "./statusBar";
import type { Notification } from "./notification";
import { isMarkdown, isMermaid, isSvg, isTextFile } from "../core/utils/fileType";
import { isRelativeLink, resolveRelativePath } from "../core/utils/path";
import { FileViewerContextMenu, type FileViewerContextMenuDeps } from "./fileViewerContextMenu";
import { writeClipboardText } from "../core/services/clipboard";
import Prism from "prismjs";
import "prismjs/themes/prism-okaidia.css";
import "prismjs/plugins/toolbar/prism-toolbar.css";
import "prismjs/plugins/line-numbers/prism-line-numbers.css";
import "prismjs/plugins/toolbar/prism-toolbar";
import "prismjs/plugins/copy-to-clipboard/prism-copy-to-clipboard";
import "prismjs/plugins/line-numbers/prism-line-numbers";

// Load common language components
import "prismjs/components/prism-java";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-python";
import "prismjs/components/prism-css";
import "prismjs/components/prism-json";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-go";
import "prismjs/components/prism-rust";
import "prismjs/components/prism-dart";
import "prismjs/components/prism-c";
import "prismjs/components/prism-cpp";
import "prismjs/components/prism-csharp";
// PHP requires markup-templating as a dependency
import "prismjs/components/prism-markup-templating";
import "prismjs/components/prism-php";
import "prismjs/components/prism-ruby";
import "prismjs/components/prism-sql";
import "prismjs/components/prism-yaml";
import "prismjs/components/prism-ini";
import "prismjs/components/prism-scss";
import "prismjs/components/prism-lua";
import "prismjs/components/prism-perl";
import "prismjs/components/prism-protobuf";

export interface MermaidRendererLike {
  render(container: HTMLElement): Promise<void>;
  setCurrentFilePath(path: string | null): void;
}

export class FileViewer {
  private currentEntry: FsEntry | null = null;
  private currentState: ViewerState | null = null;
  private markdownMode: MarkdownViewMode = "preview";
  private previewFrame: number | null = null;
  private dirty = false;
  private onLinkClick: ((entry: FsEntry) => void) | null = null;
  private onFolderLinkClick: ((entry: FsEntry) => void) | null = null;
  private mermaidRenderToken = 0;
  private lastMermaidSvg: string | null = null;
  private lastMermaidFromCache = false;
  private mermaidPreviewStale = false;
  private contextMenu: FileViewerContextMenu | null = null;
  private lastMousePosition: { x: number; y: number } | null = null;
  private selectionLevel: 'word' | 'line' | 'function' | 'class' | 'file' = 'word';
  private lastSelectionTime = 0;
  private translating = false;

  constructor(
    private markdownPane: HTMLElement,
    private bilingualPane: HTMLElement,
    private svgPane: HTMLElement,
    private emptyPane: HTMLElement,
    private svgViewport: SvgViewport,
    private statusBar: StatusBar,
    private fileLabel: HTMLElement | null,
    private deps: {
      viewerArea: HTMLElement;
      editorPane: HTMLElement;
      editor: HTMLTextAreaElement;
      viewerTools: HTMLElement;
      modeButtons: NodeListOf<HTMLButtonElement>;
      saveButton: HTMLButtonElement;
      onDirtyChange: (entry: FsEntry, dirty: boolean) => void;
      onStateChange: (entry: FsEntry, state: ViewerState) => void;
    },
    private notifier: Notification,
    private mermaidRenderer: MermaidRendererLike,
  ) {
    this.deps.modeButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const mode = button.dataset.markdownMode;
        if (mode === "preview" || mode === "edit" || mode === "bilingual") {
          this.setMarkdownMode(mode);
        }
      });
    });

    this.deps.editor.addEventListener("input", () => this.onEditorInput());
    this.deps.editor.addEventListener("scroll", () => this.syncPreviewScroll());
    this.deps.saveButton.addEventListener("click", () => {
      void this.save();
    });

    // 为 textarea 添加右键菜单事件监听（用于编辑模式）
    this.deps.editor.addEventListener("contextmenu", (event) => {
      this.handleTextareaContextMenu(event);
    });

    // 为 markdownPane 添加右键菜单事件监听（用于预览/只读模式）
    this.markdownPane.addEventListener("contextmenu", (event) => {
      this.handleMarkdownPaneContextMenu(event);
    });

    // 跟踪鼠标在编辑器上的位置
    this.deps.editor.addEventListener("mousemove", (event) => {
      this.lastMousePosition = { x: event.clientX, y: event.clientY };
    });

    // 跟踪鼠标在预览面板上的位置
    this.markdownPane.addEventListener("mousemove", (event) => {
      this.lastMousePosition = { x: event.clientX, y: event.clientY };
    });

    this.applyMarkdownLayout();
    this.updateModeButtons();
    this.setViewerToolsVisible(false);
    this.updateSaveButton();
    this.svgViewport.setStateChangeHandler((state) => this.onSvgViewportChange(state));
  }

  
  setLinkClickHandler(handler: (entry: FsEntry) => void) {
    this.onLinkClick = handler;
  }

  setFolderLinkClickHandler(handler: (entry: FsEntry) => void) {
    this.onFolderLinkClick = handler;
  }

  /**
   * 设置右键菜单依赖项
   */
  setContextMenuDependencies(deps: FileViewerContextMenuDeps) {
    if (!this.contextMenu) {
      this.contextMenu = new FileViewerContextMenu(deps);
    }
  }

  /**
   * 处理 markdownPane 的右键菜单事件（用于预览/只读模式）
   */
  private handleMarkdownPaneContextMenu(event: MouseEvent) {
    console.log('[FileViewer] MarkdownPane context menu triggered');
    console.log('[FileViewer] currentEntry:', this.currentEntry);
    console.log('[FileViewer] currentState:', this.currentState);
    console.log('[FileViewer] contextMenu:', this.contextMenu);

    // 只在查看文本文件时显示菜单
    if (!this.currentEntry || !this.currentState) {
      console.log('[FileViewer] No current entry or state, returning');
      return;
    }

    // 只对文本文件启用右键菜单
    if (!isTextFile(this.currentEntry.name)) {
      console.log('[FileViewer] Not a text file:', this.currentEntry.name);
      return;
    }

    // 必须是 text 模式
    if (this.currentState.mode !== 'text') {
      console.log('[FileViewer] Not in text mode:', this.currentState.mode);
      return;
    }

    console.log('[FileViewer] Text file detected, preventing default menu');

    // 阻止默认右键菜单
    event.preventDefault();
    event.stopPropagation();

    // 从点击位置计算行号
    const lineNumber = this.getLineNumberFromClick(event);
    console.log('[FileViewer] Line number from click:', lineNumber);

    // 打开右键菜单
    if (this.contextMenu) {
      console.log('[FileViewer] Opening context menu');
      this.contextMenu.open(lineNumber, event);
    } else {
      console.warn('[FileViewer] Context menu not initialized yet');
    }
  }

  /**
   * 处理 textarea 的右键菜单事件（用于编辑模式）
   */
  private handleTextareaContextMenu(event: MouseEvent) {
    console.log('[FileViewer] Textarea context menu triggered');
    console.log('[FileViewer] currentEntry:', this.currentEntry);
    console.log('[FileViewer] currentState:', this.currentState);
    console.log('[FileViewer] contextMenu:', this.contextMenu);

    // 只在查看文本文件（非 markdown、svg 等）时显示菜单
    if (!this.currentEntry || !this.currentState) {
      console.log('[FileViewer] No current entry or state, returning');
      return;
    }

    // 只对文本文件启用右键菜单
    if (!isTextFile(this.currentEntry.name)) {
      console.log('[FileViewer] Not a text file:', this.currentEntry.name);
      return;
    }

    console.log('[FileViewer] Text file detected, preventing default menu');

    // 阻止默认右键菜单
    event.preventDefault();
    event.stopPropagation();

    // 获取光标所在行号
    const lineNumber = this.getLineNumberFromCursor();
    console.log('[FileViewer] Line number:', lineNumber);

    // 打开右键菜单
    if (this.contextMenu) {
      console.log('[FileViewer] Opening context menu');
      this.contextMenu.open(lineNumber, event);
    } else {
      console.warn('[FileViewer] Context menu not initialized yet');
    }
  }

  /**
   * 从点击位置计算行号（用于预览模式）
   *
   * 方法：
   * 1. 首先尝试从用户选中的文本计算行号（最准确）
   * 2. 如果没有选中文本，使用点击位置的文本内容匹配
   */
  private getLineNumberFromClick(event: MouseEvent): number {
    // 方法 1: 从选中的文本计算行号（推荐用户先选中一行）
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) {
      const selectedText = selection.toString();
      const lineNumber = this.findLineNumberByText(selectedText);
      if (lineNumber >= 0) {
        console.log('[FileViewer] Found line number from selection:', lineNumber);
        return lineNumber;
      }
    }

    // 方法 2: 尝试从点击的元素获取行内容
    let target = event.target as HTMLElement;

    // 向上查找最近的包含文本的元素
    while (target && target !== this.markdownPane) {
      const textContent = target.textContent?.trim();
      if (textContent && textContent.length > 0) {
        const lineNumber = this.findLineNumberByText(textContent);
        if (lineNumber >= 0) {
          console.log('[FileViewer] Found line number from element:', lineNumber);
          return lineNumber;
        }
      }
      target = target.parentElement as HTMLElement;
    }

    // 方法 3: 使用鼠标位置粗略估算行号
    const lineNumber = this.estimateLineNumberFromPosition(event);
    console.log('[FileViewer] Estimated line number from position:', lineNumber);
    return lineNumber;
  }

  /**
   * 通过文本内容查找行号（精确匹配整行）
   */
  private findLineNumberByText(text: string): number {
    if (!this.currentState?.content) {
      return -1;
    }

    const lines = this.currentState.content.split('\n');
    const searchText = text.trim();

    // 首先尝试精确匹配整行
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim() === searchText) {
        return i;
      }
    }

    // 如果没有精确匹配，尝试查找包含该文本的行
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(searchText)) {
        return i;
      }
    }

    // 如果选中的是多行，尝试匹配第一行
    const firstLine = searchText.split('\n')[0].trim();
    if (firstLine) {
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim() === firstLine || lines[i].includes(firstLine)) {
          return i;
        }
      }
    }

    return -1;
  }

  /**
   * 根据鼠标位置估算行号（不精确，用作后备方案）
   */
  private estimateLineNumberFromPosition(event: MouseEvent): number {
    const pre = this.markdownPane.querySelector('pre');
    if (!pre || !this.currentState?.content) {
      return 0;
    }

    const preRect = pre.getBoundingClientRect();
    const clickY = event.clientY - preRect.top;

    // 获取行高（假设所有行高度一致）
    const code = pre.querySelector('code');
    if (!code) {
      return 0;
    }

    // 获取代码块的总高度和总行数
    const totalLines = this.currentState.content.split('\n').length;
    const totalHeight = code.getBoundingClientRect().height;
    const lineHeight = totalHeight / totalLines;

    // 根据点击位置计算行号
    const estimatedLine = Math.floor(clickY / lineHeight);
    return Math.max(0, Math.min(estimatedLine, totalLines - 1));
  }

  /**
   * 从光标位置计算行号（使用 JavaScript 实现，性能最优）
   */
  private getLineNumberFromCursor(): number {
    const textarea = this.deps.editor;
    const cursorPosition = textarea.selectionStart;
    const textBeforeCursor = textarea.value.substring(0, cursorPosition);
    const lineNumber = textBeforeCursor.split('\n').length - 1;
    return lineNumber;
  }

  /**
   * 选中鼠标下方的单词
   */
  selectWordAtMouse(): boolean {
    if (!this.lastMousePosition) {
      return false;
    }

    // 检查是否超过5秒，重置选择级别
    const now = Date.now();
    if (now - this.lastSelectionTime > 5000) {
      this.selectionLevel = 'word';
    }
    this.lastSelectionTime = now;

    // 检查是否在编辑模式
    const isEditing = this.markdownMode === "edit" &&
      (this.currentState?.mode === "markdown" || this.currentState?.mode === "mermaid" || this.currentState?.mode === "text");

    let success = false;
    if (isEditing) {
      // 编辑模式：在 textarea 中选择
      success = this.selectInTextarea();
    } else {
      // 预览模式：在预览内容中选择
      success = this.selectInPreview();
    }

    // 如果成功，升级选择级别
    if (success) {
      this.upgradeSelectionLevel();
    }

    return success;
  }

  private upgradeSelectionLevel() {
    const levels: Array<'word' | 'line' | 'function' | 'class' | 'file'> = ['word', 'line', 'function', 'class', 'file'];
    const currentIndex = levels.indexOf(this.selectionLevel);
    if (currentIndex < levels.length - 1) {
      this.selectionLevel = levels[currentIndex + 1];
    }
  }

  private selectInTextarea(): boolean {
    if (!this.lastMousePosition) {
      return false;
    }

    const textarea = this.deps.editor;
    const text = textarea.value;

    // 获取当前光标位置或鼠标位置
    let charIndex = -1;
    const rect = textarea.getBoundingClientRect();

    if (
      this.lastMousePosition.x >= rect.left &&
      this.lastMousePosition.x <= rect.right &&
      this.lastMousePosition.y >= rect.top &&
      this.lastMousePosition.y <= rect.bottom
    ) {
      // @ts-ignore
      if (document.caretPositionFromPoint) {
        // @ts-ignore
        const position = document.caretPositionFromPoint(
          this.lastMousePosition.x,
          this.lastMousePosition.y
        );
        if (position && position.offsetNode === textarea) {
          charIndex = position.offset;
        }
      } else if (document.caretRangeFromPoint) {
        const range = document.caretRangeFromPoint(
          this.lastMousePosition.x,
          this.lastMousePosition.y
        );
        if (range && range.startContainer === textarea) {
          charIndex = range.startOffset;
        }
      }

      if (charIndex === -1) {
        charIndex = this.estimateCharIndexFromMouse(textarea, this.lastMousePosition);
      }
    }

    if (charIndex === -1) {
      charIndex = textarea.selectionStart;
    }

    let start = 0;
    let end = text.length;

    switch (this.selectionLevel) {
      case 'word':
        ({ start, end } = this.findWordBounds(text, charIndex));
        break;
      case 'line':
        ({ start, end } = this.findLineBounds(text, charIndex));
        break;
      case 'function':
        ({ start, end } = this.findFunctionBounds(text, charIndex));
        break;
      case 'class':
        ({ start, end } = this.findClassBounds(text, charIndex));
        break;
      case 'file':
        start = 0;
        end = text.length;
        break;
    }

    if (start < end) {
      const lineNumber = text.substring(0, charIndex).split('\n').length;
      const filePath = this.currentEntry?.path || '';
      console.log(`${filePath}:${lineNumber}`);
      this.statusBar.setInfo(`${filePath}:${lineNumber} [${this.selectionLevel}]`);

      textarea.focus();
      textarea.setSelectionRange(start, end);
      return true;
    }

    return false;
  }

  private selectInPreview(): boolean {
    if (!this.lastMousePosition) {
      return false;
    }

    const range = document.caretRangeFromPoint(
      this.lastMousePosition.x,
      this.lastMousePosition.y
    );

    if (!range) {
      return false;
    }

    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE) {
      return false;
    }

    const lineNumber = this.getLineNumberFromNode(node);
    const filePath = this.currentEntry?.path || '';
    console.log(`${filePath}:${lineNumber}`);
    this.statusBar.setInfo(`${filePath}:${lineNumber} [${this.selectionLevel}]`);

    const selection = window.getSelection();
    if (!selection) {
      return false;
    }

    let selectionRange: Range | null = null;

    switch (this.selectionLevel) {
      case 'word':
        selectionRange = this.findWordRangeInPreview(node, range.startOffset);
        break;
      case 'line':
        selectionRange = this.findLineRangeInPreview(node);
        break;
      case 'function':
      case 'class':
      case 'file':
        // 对于预览模式，function/class/file 都选择整个代码块
        selectionRange = this.findCodeBlockRange();
        break;
    }

    if (selectionRange) {
      selection.removeAllRanges();
      selection.addRange(selectionRange);
      return true;
    }

    return false;
  }

  private findWordRangeInPreview(node: Node, offset: number): Range | null {
    const text = node.textContent || '';
    const wordBoundary = /[\w\u4e00-\u9fa5]/;

    let start = offset;
    while (start > 0 && wordBoundary.test(text[start - 1])) {
      start--;
    }

    let end = offset;
    while (end < text.length && wordBoundary.test(text[end])) {
      end++;
    }

    if (start < end) {
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      return range;
    }

    return null;
  }

  private findLineRangeInPreview(node: Node): Range | null {
    // 找到包含当前节点的行
    let lineStart = node;
    let lineEnd = node;

    // 向前找到行首
    while (lineStart.previousSibling) {
      const prev = lineStart.previousSibling;
      if (prev.nodeType === Node.TEXT_NODE && prev.textContent?.includes('\n')) {
        break;
      }
      lineStart = prev;
    }

    // 向后找到行尾
    while (lineEnd.nextSibling) {
      const next = lineEnd.nextSibling;
      if (next.nodeType === Node.TEXT_NODE && next.textContent?.includes('\n')) {
        break;
      }
      lineEnd = next;
    }

    const range = document.createRange();
    range.setStartBefore(lineStart);
    range.setEndAfter(lineEnd);
    return range;
  }

  private findCodeBlockRange(): Range | null {
    // 选择整个代码块
    const codeBlock = this.markdownPane.querySelector('pre code');
    if (codeBlock) {
      const range = document.createRange();
      range.selectNodeContents(codeBlock);
      return range;
    }
    return null;
  }

  private findWordBounds(text: string, charIndex: number): { start: number; end: number } {
    const wordBoundary = /[\w\u4e00-\u9fa5]/;
    let start = charIndex;
    while (start > 0 && wordBoundary.test(text[start - 1])) {
      start--;
    }
    let end = charIndex;
    while (end < text.length && wordBoundary.test(text[end])) {
      end++;
    }
    return { start, end };
  }

  private findLineBounds(text: string, charIndex: number): { start: number; end: number } {
    let start = charIndex;
    while (start > 0 && text[start - 1] !== '\n') {
      start--;
    }
    let end = charIndex;
    while (end < text.length && text[end] !== '\n') {
      end++;
    }
    return { start, end };
  }

  private findFunctionBounds(text: string, charIndex: number): { start: number; end: number } {
    const lines = text.split('\n');
    const currentLine = text.substring(0, charIndex).split('\n').length - 1;

    // 查找函数定义的正则（支持多种语言）
    const functionPatterns = [
      /^\s*(function|def|fn|func|fun|void|int|String|bool|double|float|async|static|public|private|protected)\s+\w+\s*\(/,
      /^\s*\w+\s+\w+\s*\([^)]*\)\s*\{/, // Java/C++ style
      /^\s*\w+\s*:\s*\([^)]*\)\s*=>/, // Arrow function
    ];

    let functionStart = -1;
    let functionEnd = -1;

    // 向上查找函数开始
    for (let i = currentLine; i >= 0; i--) {
      if (functionPatterns.some(pattern => pattern.test(lines[i]))) {
        functionStart = i;
        break;
      }
    }

    if (functionStart === -1) {
      return { start: 0, end: text.length };
    }

    // 向下查找函数结束（通过括号匹配）
    let braceCount = 0;
    let foundStart = false;
    for (let i = functionStart; i < lines.length; i++) {
      const line = lines[i];
      for (const char of line) {
        if (char === '{') {
          braceCount++;
          foundStart = true;
        } else if (char === '}') {
          braceCount--;
          if (foundStart && braceCount === 0) {
            functionEnd = i;
            break;
          }
        }
      }
      if (functionEnd !== -1) break;
    }

    if (functionEnd === -1) {
      functionEnd = lines.length - 1;
    }

    const start = lines.slice(0, functionStart).join('\n').length + (functionStart > 0 ? 1 : 0);
    const end = lines.slice(0, functionEnd + 1).join('\n').length;

    return { start, end };
  }

  private findClassBounds(text: string, charIndex: number): { start: number; end: number } {
    const lines = text.split('\n');
    const currentLine = text.substring(0, charIndex).split('\n').length - 1;

    // 查找类定义的正则
    const classPatterns = [
      /^\s*(class|interface|struct|enum)\s+\w+/,
      /^\s*(public|private|protected)?\s*(class|interface|struct|enum)\s+\w+/,
    ];

    let classStart = -1;
    let classEnd = -1;

    // 向上查找类开始
    for (let i = currentLine; i >= 0; i--) {
      if (classPatterns.some(pattern => pattern.test(lines[i]))) {
        classStart = i;
        break;
      }
    }

    if (classStart === -1) {
      return { start: 0, end: text.length };
    }

    // 向下查找类结束
    let braceCount = 0;
    let foundStart = false;
    for (let i = classStart; i < lines.length; i++) {
      const line = lines[i];
      for (const char of line) {
        if (char === '{') {
          braceCount++;
          foundStart = true;
        } else if (char === '}') {
          braceCount--;
          if (foundStart && braceCount === 0) {
            classEnd = i;
            break;
          }
        }
      }
      if (classEnd !== -1) break;
    }

    if (classEnd === -1) {
      classEnd = lines.length - 1;
    }

    const start = lines.slice(0, classStart).join('\n').length + (classStart > 0 ? 1 : 0);
    const end = lines.slice(0, classEnd + 1).join('\n').length;

    return { start, end };
  }

  copyFilePathAndLine(): boolean {
    if (!this.currentEntry) {
      return false;
    }

    const filePath = this.currentEntry.path;
    let lineNumber = 1;

    // 检查是否在编辑模式
    const isEditing = this.markdownMode === "edit" &&
      (this.currentState?.mode === "markdown" || this.currentState?.mode === "mermaid" || this.currentState?.mode === "text");

    if (isEditing) {
      // 编辑模式：从 textarea 获取行号
      const textarea = this.deps.editor;
      const cursorPos = textarea.selectionStart;
      const text = textarea.value;
      lineNumber = text.substring(0, cursorPos).split('\n').length;
    } else if (this.lastMousePosition) {
      // 预览模式：从鼠标位置获取行号
      const range = document.caretRangeFromPoint(
        this.lastMousePosition.x,
        this.lastMousePosition.y
      );

      if (range && range.startContainer.nodeType === Node.TEXT_NODE) {
        lineNumber = this.getLineNumberFromNode(range.startContainer);
      }
    }

    const pathAndLine = `${filePath}:${lineNumber}`;

    writeClipboardText(pathAndLine)
      .then(() => {
        this.statusBar.setInfo(`已复制: ${pathAndLine}`);
        console.log(`已复制到剪贴板: ${pathAndLine}`);
      })
      .catch((error) => {
        console.error('复制失败:', error);
        this.statusBar.setInfo('复制失败');
      });

    return true;
  }

  private getLineNumberFromNode(node: Node): number {
    // 向上查找包含行号的元素
    let element = node.parentElement;
    while (element) {
      // 检查是否有 line-numbers-rows 类（Prism.js 的行号）
      const lineNumbersRows = element.querySelector('.line-numbers-rows');
      if (lineNumbersRows) {
        // 找到当前节点在哪一行
        let currentNode: Node | null = node;
        let lineCount = 1;

        // 向上遍历找到 code 元素
        while (currentNode && currentNode !== element) {
          if (currentNode.previousSibling) {
            currentNode = currentNode.previousSibling;
            // 计算换行符数量
            if (currentNode.nodeType === Node.TEXT_NODE) {
              const text = currentNode.textContent || '';
              lineCount += (text.match(/\n/g) || []).length;
            }
          } else {
            currentNode = currentNode.parentNode;
          }
        }

        return lineCount;
      }
      element = element.parentElement;
    }

    return 1;
  }

  /**
   * 根据鼠标位置估算字符索引
   */
  private estimateCharIndexFromMouse(
    textarea: HTMLTextAreaElement,
    mousePos: { x: number; y: number }
  ): number {
    const rect = textarea.getBoundingClientRect();
    const style = window.getComputedStyle(textarea);

    // 获取字体大小和行高
    const fontSize = parseFloat(style.fontSize);
    const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.2;

    // 计算相对位置
    const relativeX = mousePos.x - rect.left - parseFloat(style.paddingLeft);
    const relativeY = mousePos.y - rect.top - parseFloat(style.paddingTop) + textarea.scrollTop;

    // 估算行号
    const lineIndex = Math.floor(relativeY / lineHeight);

    // 估算列号（粗略估计）
    const charWidth = fontSize * 0.6; // 平均字符宽度
    const colIndex = Math.floor(relativeX / charWidth);

    // 转换为字符索引
    const lines = textarea.value.split('\n');
    let charIndex = 0;

    for (let i = 0; i < lineIndex && i < lines.length; i++) {
      charIndex += lines[i].length + 1; // +1 for newline
    }

    if (lineIndex < lines.length) {
      charIndex += Math.min(colIndex, lines[lineIndex].length);
    }

    return Math.min(charIndex, textarea.value.length);
  }

  get entry() {
    return this.currentEntry;
  }

  get state() {
    return this.currentState;
  }

  getMarkdownMode() {
    return this.markdownMode;
  }

  isDirty() {
    return this.dirty;
  }

  updateEntry(entry: FsEntry) {
    if (!this.currentEntry || !this.currentState) {
      return;
    }
    this.currentEntry = entry;
    this.fileLabel && (this.fileLabel.textContent = entry.name);
    this.statusBar.setFile(entry.path);
    if (this.currentState.mode === "markdown" || this.currentState.mode === "mermaid") {
      this.updateMarkdownStatus(this.currentState.content);
    }
  }

  async open(entry: FsEntry): Promise<ViewerState | null> {
    try {
      const content = await invoke<string>("read_file", { path: entry.path });
      return this.display(entry, content, undefined, { dirty: false, resetScroll: true, notifyDirty: true });
    } catch (error) {
      console.error(error);
      this.notifier.show(`读取文件失败：${(error as Error).message ?? error}`);
      return null;
    }
  }

  renderFromCache(entry: FsEntry, state: ViewerState, options: { dirty?: boolean } = {}) {
    this.display(entry, state.content, state.mode, {
      dirty: options.dirty ?? false,
      resetScroll: false,
      notifyDirty: false,
      svgState: state.svgState,
    });
  }

  async reload(): Promise<ViewerState | null> {
    if (!this.currentEntry) {
      return null;
    }

    try {
      const content = await invoke<string>("read_file", { path: this.currentEntry.path });
      return this.display(this.currentEntry, content, this.currentState?.mode, {
        dirty: false,
        resetScroll: false,
        notifyDirty: true,
        svgState: this.currentState?.svgState,
      });
    } catch (error) {
      console.error(error);
      this.notifier.show(`重新加载文件失败：${(error as Error).message ?? error}`);
      return null;
    }
  }

  reset() {
    this.currentEntry = null;
    this.currentState = null;
    this.dirty = false;
    this.markdownPane.classList.add("hidden");
    this.svgPane.classList.add("hidden");
    this.emptyPane.classList.remove("hidden");
    this.deps.editorPane.classList.add("hidden");
    this.deps.editorPane.setAttribute("hidden", "");
    this.deps.editorPane.style.display = "none";
    this.deps.editorPane.setAttribute("aria-hidden", "true");
    this.deps.editor.value = "";
    this.deps.viewerArea.classList.remove("editing");
    this.setViewerToolsVisible(false);
    this.updateSaveButton();
    this.fileLabel && (this.fileLabel.textContent = "未选择");
    this.statusBar.reset();
  }

  setMarkdownMode(mode: MarkdownViewMode) {
    if (this.markdownMode === mode) {
      return;
    }
    this.markdownMode = mode;
    this.updateModeButtons();

    if (!this.currentState) {
      return;
    }

    if (this.currentState.mode === "markdown") {
      if (mode === "bilingual") {
        void this.showBilingual(this.currentState.content);
      } else {
        this.showMarkdown(this.currentState.content, false);
        if (this.markdownMode === "edit") {
          this.syncPreviewScroll();
        }
      }
    } else if (this.currentState.mode === "mermaid") {
      this.showMermaid(this.currentState.content, false, this.currentState.svgState);
    }
  }

  async save(): Promise<boolean> {
    if (
      !this.currentEntry ||
      !this.currentState ||
      (this.currentState.mode !== "markdown" && this.currentState.mode !== "mermaid" && this.currentState.mode !== "text")
    ) {
      this.notifier.show("当前没有可保存的文件");
      return false;
    }

    const content = this.deps.editor.value;
    const mode = this.currentState.mode;
    const previousDisabled = this.deps.saveButton.disabled;
    this.deps.saveButton.disabled = true;

    try {
      await invoke("write_file", { path: this.currentEntry.path, content });
      this.currentState = { mode, content };
      this.deps.onStateChange(this.currentEntry, this.currentState);
      this.applyDirtyState(false, true);
      if (mode === "mermaid") {
        await this.renderMermaidPreview(content, this.currentState.svgState, { force: true });
      }
      this.notifier.show(`已保存文件：${this.currentEntry.name}`);
      return true;
    } catch (error) {
      console.error(error);
      this.notifier.show(`保存文件失败：${(error as Error).message ?? error}`);
      return false;
    } finally {
      this.deps.saveButton.disabled = previousDisabled;
      this.updateSaveButton();
    }
  }

  private display(
    entry: FsEntry,
    content: string,
    forcedMode?: ViewerMode,
    options: { dirty?: boolean; resetScroll?: boolean; notifyDirty?: boolean; svgState?: SvgViewportState } = {},
  ): ViewerState {
    const { dirty = false, resetScroll = true, notifyDirty = false } = options;
    const mode = forcedMode ?? this.detectMode(entry.name);

    const previousEntry = this.currentEntry;
    const isDifferentFile = !previousEntry || previousEntry.path !== entry.path;
    this.currentEntry = entry;
    this.currentState = { content, mode };

    if (mode === "mermaid") {
      if (isDifferentFile) {
        this.resetMermaidPreviewState();
      }
    } else {
      this.resetMermaidPreviewState();
    }

    switch (mode) {
      case "markdown":
        this.showMarkdown(content, resetScroll);
        this.currentState.svgState = undefined;
        break;
      case "mermaid":
        this.showMermaid(content, resetScroll, options.svgState);
        break;
      case "svg":
        this.showSvg(content, options.svgState);
        this.currentState.svgState = this.svgViewport.getState();
        break;
      case "text":
        this.showText(content, resetScroll);
        this.currentState.svgState = undefined;
        break;
      default:
        this.showUnsupported();
        this.currentState.svgState = undefined;
        break;
    }

    this.applyDirtyState(dirty, notifyDirty);
    this.statusBar.setFile(entry.path);
    this.fileLabel && (this.fileLabel.textContent = entry.path);
    return this.currentState;
  }

  private showMarkdown(content: string, resetScroll: boolean) {
    this.emptyPane.classList.add("hidden");
    this.svgPane.classList.add("hidden");
    this.markdownPane.classList.remove("hidden");
    this.deps.editor.value = content;

    this.renderMarkdownImmediate(content, resetScroll);
    this.setupMarkdownLinkHandler();  // Setup link click handler

    this.statusBar.setZoom("—");
    this.setViewerToolsVisible(true);
    this.applyMarkdownLayout();
    this.updateMarkdownStatus(content);
    if (this.markdownMode === "edit") {
      this.syncPreviewScroll();
    }
    this.updateSaveButton();
  }

  private async showBilingual(content: string) {
    this.emptyPane.classList.add("hidden");
    this.svgPane.classList.add("hidden");
    this.markdownPane.classList.remove("hidden");
    this.bilingualPane.classList.remove("hidden");

    this.renderMarkdownImmediate(content, false);
    this.setupMarkdownLinkHandler();

    this.bilingualPane.innerHTML = '<div class="bilingual-loading">正在翻译...</div>';

    this.statusBar.setZoom("—");
    this.setViewerToolsVisible(true);
    this.applyMarkdownLayout();
    this.updateMarkdownStatus(content);
    this.updateSaveButton();

    if (this.translating) return;

    try {
      this.translating = true;

      const { BilingualProcessor } = await import("../core/services/bilingualProcessor");
      const { MarkdownParser } = await import("../core/services/markdownParser");
      const { TranslationService } = await import("../core/services/translationService");
      const { TranslationCache } = await import("../core/services/translationCache");

      const cache = new TranslationCache();
      await cache.init();

      const service = new TranslationService();
      await service.ensureServiceRunning();

      const parser = new MarkdownParser();
      const processor = new BilingualProcessor(parser, cache, service);

      const translated = await processor.process(content);

      this.bilingualPane.innerHTML = "";
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = renderMarkdown(translated);
      this.bilingualPane.appendChild(tempDiv);

      this.setupBilingualScrollSync();
    } catch (error) {
      console.error("Translation failed:", error);
      this.bilingualPane.innerHTML = '<div class="bilingual-loading">翻译失败，请检查翻译服务是否正常运行</div>';
    } finally {
      this.translating = false;
    }
  }

  private setupBilingualScrollSync() {
    const syncScroll = (source: HTMLElement, target: HTMLElement) => {
      const ratio = source.scrollTop / (source.scrollHeight - source.clientHeight);
      target.scrollTop = ratio * (target.scrollHeight - target.clientHeight);
    };

    this.markdownPane.addEventListener("scroll", () => {
      syncScroll(this.markdownPane, this.bilingualPane);
    });

    this.bilingualPane.addEventListener("scroll", () => {
      syncScroll(this.bilingualPane, this.markdownPane);
    });
  }

  private showMermaid(content: string, resetScroll: boolean, initialState?: SvgViewportState) {
    this.deps.editor.value = content;
    this.setViewerToolsVisible(true);
    this.applyMarkdownLayout();

    if (this.markdownMode === "edit") {
      this.prepareMermaidEditor(resetScroll);
      this.statusBar.setZoom("—");
      this.updateMarkdownStatus(content);
      this.updateSaveButton();
      return;
    }

    this.prepareMermaidPreview();

    if (this.lastMermaidSvg) {
      try {
        const { sizeKb, dimensionInfo } = this.loadSvgIntoViewport(
          this.lastMermaidSvg,
          initialState ?? this.currentState?.svgState,
        );
        if (this.currentState) {
          this.currentState.svgState = this.svgViewport.getState();
        }
        let info = `Mermaid • 预览模式 • ${dimensionInfo} • ${sizeKb} KB`;
        if (this.lastMermaidFromCache) {
          info += " • 缓存";
        }
        if (this.mermaidPreviewStale) {
          info += " • 预览待更新";
        }
        this.statusBar.setInfo(info);
      } catch (error) {
        console.error("加载缓存的 Mermaid SVG 失败", error);
        this.statusBar.setInfo("Mermaid • 预览模式 • 等待渲染");
      }
    } else {
      this.statusBar.setInfo("Mermaid • 预览模式 • 等待渲染");
    }

    void this.renderMermaidPreview(content, initialState ?? this.currentState?.svgState, {
      force: !this.lastMermaidSvg || this.mermaidPreviewStale,
    });
    this.updateMarkdownStatus(content);
    this.updateSaveButton();
  }

  private prepareMermaidEditor(resetScroll: boolean) {
    this.emptyPane.classList.add("hidden");
    this.svgPane.classList.add("hidden");
    this.markdownPane.classList.remove("hidden");

    const hasSvg = Boolean(this.lastMermaidSvg);
    const note = this.mermaidPreviewStale
      ? "内容已修改，保存后更新预览。"
      : "切换到预览模式可使用缩放与平移功能。";

    if (hasSvg) {
      this.markdownPane.innerHTML = `
        <div class="mermaid-editor-note">${note}</div>
        <div class="mermaid-editor-preview">${this.lastMermaidSvg ?? ""}</div>
      `;
    } else {
      this.markdownPane.innerHTML = `<p class="mermaid-editor-note">${note}</p>`;
    }

    if (resetScroll) {
      this.markdownPane.scrollTo({ top: 0 });
    }
  }

  private prepareMermaidPreview() {
    this.emptyPane.classList.add("hidden");
    this.markdownPane.classList.add("hidden");
    this.svgPane.classList.remove("hidden");
    this.deps.editorPane.classList.add("hidden");
    this.deps.editorPane.setAttribute("hidden", "");
    this.deps.editorPane.style.display = "none";
    this.deps.editorPane.setAttribute("aria-hidden", "true");
    this.deps.viewerArea.classList.remove("editing");
  }

  private showSvg(content: string, initialState?: SvgViewportState) {
    this.emptyPane.classList.add("hidden");
    this.markdownPane.classList.add("hidden");
    this.svgPane.classList.remove("hidden");
    this.deps.editorPane.classList.add("hidden");
    this.deps.editorPane.setAttribute("hidden", "");
    this.deps.editorPane.style.display = "none";
    this.deps.editorPane.setAttribute("aria-hidden", "true");
    this.deps.viewerArea.classList.remove("editing");
    this.setViewerToolsVisible(false);
    this.updateSaveButton();

    try {
      const { sizeKb, dimensionInfo } = this.loadSvgIntoViewport(content, initialState);
      this.statusBar.setInfo(`SVG • ${dimensionInfo} • ${sizeKb} KB`);
    } catch (error) {
      console.error(error);
      this.notifier.show(`SVG 加载失败：${(error as Error).message ?? error}`);
      this.showUnsupported();
      return;
    }
  }

  private loadSvgIntoViewport(svg: string, initialState?: SvgViewportState) {
    this.svgViewport.loadSvg(svg, initialState);
    const sizeKb = (svg.length / 1024).toFixed(1);
    let dimensionInfo = "尺寸未知";
    const baseBox = this.svgViewport.getBaseViewBox();
    if (baseBox) {
      dimensionInfo = `${Math.round(baseBox.width)} × ${Math.round(baseBox.height)}`;
    } else {
      const svgElement = this.svgViewport.getSvgElement();
      if (svgElement) {
        const viewBox = svgElement.viewBox?.baseVal;
        if (viewBox && viewBox.width && viewBox.height) {
          dimensionInfo = `${Math.round(viewBox.width)} × ${Math.round(viewBox.height)}`;
        }
      }
    }
    return { sizeKb, dimensionInfo };
  }

  private showText(content: string, resetScroll: boolean) {
    this.emptyPane.classList.add("hidden");
    this.svgPane.classList.add("hidden");
    this.markdownPane.classList.remove("hidden");
    this.deps.editor.value = content;

    // 显示格式化的文本内容，带语法高亮
    this.renderTextContent(content, resetScroll);

    this.statusBar.setZoom("—");
    this.setViewerToolsVisible(true);
    this.applyMarkdownLayout();
    this.updateTextStatus(content);
    this.updateSaveButton();
  }

  private renderTextContent(content: string, resetScroll: boolean) {
    if (this.previewFrame !== null) {
      cancelAnimationFrame(this.previewFrame);
      this.previewFrame = null;
    }

    // 获取当前文件的扩展名用于语法高亮
    const fileName = this.currentEntry?.name || "";
    const extension = fileName.split('.').pop()?.toLowerCase() || "";

    // 为文本内容创建预渲染的HTML
    const html = this.renderTextAsHtml(content, extension);

    // Wrap in line-numbered container (no newlines to avoid whitespace issues)
    this.markdownPane.innerHTML = `<div class="md-line-numbered-container"><div class="md-line-numbers"></div><div class="md-content">${html}</div></div>`;

    // Generate line numbers after content is rendered
    this.generateMarkdownLineNumbers(content);

    // 应用语法高亮
    this.applyTextSyntaxHighlighting();

    if (resetScroll) {
      this.markdownPane.scrollTo({ top: 0 });
    }
  }

  private renderTextAsHtml(content: string, extension: string): string {
    // 转义HTML特殊字符
    const escapeHtml = (value: string) =>
      value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    // 检测语言并应用相应的语法高亮
    let language = "text";
    if (extension) {
      const languageMap: Record<string, string> = {
        'js': 'javascript',
        'jsx': 'jsx',
        'ts': 'typescript',
        'tsx': 'tsx',
        'py': 'python',
        'java': 'java',
        'c': 'c',
        'cpp': 'cpp',
        'cc': 'cpp',
        'cxx': 'cpp',
        'h': 'c',
        'hpp': 'cpp',
        'cs': 'csharp',
        'php': 'php',
        'rb': 'ruby',
        'go': 'go',
        'rs': 'rust',
        'dart': 'dart',
        'swift': 'swift',
        'kt': 'kotlin',
        'scala': 'scala',
        'r': 'r',
        'sql': 'sql',
        'sh': 'bash',
        'bash': 'bash',
        'zsh': 'bash',
        'fish': 'bash',
        'bat': 'batch',
        'cmd': 'batch',
        'ps1': 'powershell',
        'pl': 'perl',
        'lua': 'lua',
        'vim': 'vim',
        'el': 'lisp',
        'asm': 'asm',
        's': 'asm',
        'html': 'text',
        'htm': 'text',
        'css': 'css',
        'scss': 'scss',
        'sass': 'sass',
        'less': 'less',
        'json': 'json',
        'xml': 'xml',
        'yaml': 'yaml',
        'yml': 'yaml',
        'toml': 'toml',
        'ini': 'ini',
        'log': 'log',
        'proto': 'protobuf',
        'protodevel': 'protobuf'
      };

      language = languageMap[extension] || "text";
    }

    // 将内容包装在代码块中以便应用语法高亮
    const escapedContent = escapeHtml(content);
    return `<pre><code class="language-${language}">${escapedContent}</code></pre>`;
  }

  private applyTextSyntaxHighlighting() {
    // 查找代码块并应用语法高亮
    const codeBlocks = this.markdownPane.querySelectorAll('pre code');

    codeBlocks.forEach((block) => {
      const pre = block.parentElement;
      if (pre) {
        // 不添加 line-numbers 类，因为我们使用自定义的行号 gutter
        // pre.classList.add('line-numbers');

        // 添加中文复制按钮文本属性
        pre.setAttribute('data-prismjs-copy', '复制');
        pre.setAttribute('data-prismjs-copy-success', '已复制！');
        pre.setAttribute('data-prismjs-copy-error', '复制失败');
      }
    });

    // 应用语法高亮
    if (Prism && Prism.highlightAll) {
      Prism.highlightAll();
    }
  }

  private updateTextStatus(content: string) {
    const lines = content.split(/\r?\n/).length;
    const characters = content.length;
    const fileName = this.currentEntry?.name || "未知文件";
    const extension = fileName.split('.').pop()?.toLowerCase() || "text";

    // 获取语言显示名称
    const languageNames: Record<string, string> = {
      'javascript': 'JavaScript',
      'jsx': 'React JSX',
      'typescript': 'TypeScript',
      'tsx': 'React TSX',
      'python': 'Python',
      'java': 'Java',
      'c': 'C',
      'cpp': 'C++',
      'csharp': 'C#',
      'php': 'PHP',
      'ruby': 'Ruby',
      'go': 'Go',
      'rust': 'Rust',
      'dart': 'Dart',
      'swift': 'Swift',
      'kotlin': 'Kotlin',
      'scala': 'Scala',
      'r': 'R',
      'sql': 'SQL',
      'bash': 'Shell',
      'batch': 'Batch',
      'powershell': 'PowerShell',
      'perl': 'Perl',
      'lua': 'Lua',
      'vim': 'VimScript',
      'lisp': 'Lisp',
      'asm': 'Assembly',
      'html': 'HTML',
      'css': 'CSS',
      'scss': 'SCSS',
      'sass': 'Sass',
      'less': 'Less',
      'json': 'JSON',
      'xml': 'XML',
      'yaml': 'YAML',
      'yml': 'YAML',
      'toml': 'TOML',
      'ini': 'INI',
      'log': 'Log',
      'protobuf': 'Protocol Buffers',
      'text': 'Plain Text'
    };

    const languageName = languageNames[extension] || "Unknown";
    let info = `${languageName} • 只读模式 • ${lines} 行 • ${characters} 字符`;

    if (this.dirty) {
      info += " • 已修改";
    }

    this.statusBar.setInfo(info);
  }

  private showUnsupported() {
    this.svgPane.classList.add("hidden");
    this.deps.editorPane.classList.add("hidden");
    this.deps.editorPane.setAttribute("hidden", "");
    this.deps.editorPane.style.display = "none";
    this.deps.editorPane.setAttribute("aria-hidden", "true");
    this.deps.viewerArea.classList.remove("editing");
    this.markdownPane.classList.remove("hidden");
    this.emptyPane.classList.add("hidden");
    this.markdownPane.innerHTML = `<p>暂不支持查看该文件类型。</p>`;
    this.setViewerToolsVisible(false);
    this.updateSaveButton();
    this.statusBar.setInfo("Unsupported • 不支持的文件类型");
    this.statusBar.setZoom("—");
  }

  private renderMarkdownImmediate(content: string, resetScroll: boolean) {
    if (this.previewFrame !== null) {
      cancelAnimationFrame(this.previewFrame);
      this.previewFrame = null;
    }

    const renderedHtml = renderMarkdown(content);

    // Wrap in line-numbered container (no newlines to avoid whitespace issues)
    this.markdownPane.innerHTML = `<div class="md-line-numbered-container"><div class="md-line-numbers"></div><div class="md-content">${renderedHtml}</div></div>`;

    // Generate line numbers after content is rendered
    this.generateMarkdownLineNumbers(content);

    // Apply syntax highlighting to code blocks
    applySyntaxHighlighting(this.markdownPane);

    if (resetScroll) {
      this.markdownPane.scrollTo({ top: 0 });
    }
    // 设置当前文件��径到 MermaidRenderer
    this.mermaidRenderer.setCurrentFilePath(this.currentEntry?.path ?? null);
    void this.mermaidRenderer.render(this.markdownPane);
  }

  private generateMarkdownLineNumbers(markdown: string) {
    const lines = markdown.split('\n');
    const lineNumbersDiv = this.markdownPane.querySelector('.md-line-numbers');
    if (!lineNumbersDiv) return;

    // Create line number elements
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < lines.length; i++) {
      const lineNum = document.createElement('span');
      lineNum.className = 'md-line-number';
      lineNum.textContent = String(i + 1);
      lineNum.setAttribute('data-line', String(i));
      fragment.appendChild(lineNum);
    }

    lineNumbersDiv.appendChild(fragment);
  }

  private setupMarkdownLinkHandler() {
    // Remove previous listener if exists to avoid duplicates
    const oldHandler = (this.markdownPane as any)._linkClickHandler;
    if (oldHandler) {
      this.markdownPane.removeEventListener('click', oldHandler);
    }

    // Create new handler
    const handler = (event: Event) => {
      const target = event.target as HTMLElement;

      // Check for anchor links first
      const anchorLink = target.closest('a.md-anchor-link');
      if (anchorLink) {
        event.preventDefault();
        const href = anchorLink.getAttribute('data-href');
        if (href && href.startsWith('#')) {
          this.handleAnchorLinkClick(href.slice(1)); // Remove the '#' prefix
        }
        return;
      }

      // Check for relative path links
      const relativeLink = target.closest('a.md-relative-link');
      if (relativeLink) {
        event.preventDefault();
        const href = relativeLink.getAttribute('data-href');
        if (href) {
          void this.handleRelativeLinkClick(href);
        }
        return;
      }
    };

    // Store and attach handler
    (this.markdownPane as any)._linkClickHandler = handler;
    this.markdownPane.addEventListener('click', handler);
  }

  private handleAnchorLinkClick(targetId: string) {
    // Find the target element by ID
    const targetElement = this.markdownPane.querySelector(`#${CSS.escape(targetId)}`);
    if (targetElement) {
      // Scroll to the target element smoothly
      targetElement.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    } else {
      console.warn(`Anchor target not found: #${targetId}`);
    }
  }

  private async handleRelativeLinkClick(relativePath: string) {
    if (!this.currentEntry) {
      this.notifier.show("无法打开链接：当前没有打开的文件");
      return;
    }

    try {
      // Resolve relative path to absolute path
      const absolutePath = resolveRelativePath(this.currentEntry.path, relativePath);

      // Check if file exists by calling backend
      const entry = await invoke<FsEntry>("path_info", { path: absolutePath });

      if (entry.kind === "file") {
        // Handle file links
        if (!this.onLinkClick) {
          this.notifier.show("链接点击功能未配置");
          return;
        }
        this.onLinkClick(entry);
      } else if (entry.kind === "directory") {
        // Handle folder links
        if (!this.onFolderLinkClick) {
          this.notifier.show("文件夹链接功能未配置");
          return;
        }
        this.onFolderLinkClick(entry);
      }
    } catch (error) {
      console.error("Failed to open linked file:", error);
      this.notifier.show(`无法打开链接: ${relativePath}`);
    }
  }

  
  private resetMermaidPreviewState() {
    this.mermaidRenderToken += 1;
    this.lastMermaidSvg = null;
    this.lastMermaidFromCache = false;
    this.mermaidPreviewStale = false;
  }
  private async renderMermaidPreview(
    content: string,
    _initialState?: SvgViewportState,
    options: { force?: boolean } = {},
  ) {
    if (!this.currentEntry || this.currentState?.mode !== "mermaid") {
      return;
    }

    if (this.mermaidPreviewStale && !options.force) {
      this.updateMarkdownStatus(content);
      return;
    }

    const token = ++this.mermaidRenderToken;
    const modeLabel = this.markdownMode === "edit" ? "编辑模式" : "预览模式";
    this.statusBar.setInfo(`Mermaid • ${modeLabel} • 正在生成…`);

    try {
      // 将 .mmd 内容包装在 Markdown 中，使用现有的浏览器端渲染
      const markdownContent = `\`\`\`mermaid\n${content}\n\`\`\``;

      if (this.markdownMode === "preview") {
        // 确保预览面板可见
        this.emptyPane.classList.add("hidden");
        this.svgPane.classList.add("hidden");
        this.markdownPane.classList.remove("hidden");

        // 使用 renderMarkdown 渲染为 HTML
        const html = renderMarkdown(markdownContent);
        this.markdownPane.innerHTML = html;

        // 应用语法高亮到代码块
        applySyntaxHighlighting(this.markdownPane);

        // 使用现有的 MermaidRenderer 处理 mermaid 代码块
        this.mermaidRenderer.setCurrentFilePath(this.currentEntry.path);
        void this.mermaidRenderer.render(this.markdownPane);

        this.lastMermaidSvg = null; // 不再使用 SVG
        this.lastMermaidFromCache = false;
        this.mermaidPreviewStale = false;

        let info = "Mermaid • 预览模式 • 浏览器渲染";
        this.statusBar.setInfo(info);
      } else {
        let info = "Mermaid • 编辑模式 • 已更新";
        this.statusBar.setInfo(info);
        this.prepareMermaidEditor(false);
      }

      this.updateMarkdownStatus(content);
    } catch (error) {
      if (token !== this.mermaidRenderToken) {
        return;
      }
      const message = (error as Error).message ?? `${error}`;
      this.mermaidPreviewStale = true;
      this.notifier.show(`Mermaid 预览失败：${message}`);
      const failedLabel = this.markdownMode === "edit" ? "编辑模式" : "预览模式";
      this.statusBar.setInfo(`Mermaid • ${failedLabel} • 渲染失败`);
      this.updateMarkdownStatus(content);
    }
  }

  private markMermaidPreviewStale() {
    if (!this.currentState || this.currentState.mode !== "mermaid") {
      return;
    }
    if (!this.mermaidPreviewStale) {
      this.mermaidRenderToken += 1;
    }
    this.mermaidPreviewStale = true;
    const modeLabel = this.markdownMode === "edit" ? "编辑模式" : "预览模式";
    this.statusBar.setInfo(`Mermaid • ${modeLabel} • 预览待更新`);
    if (this.markdownMode === "edit") {
      this.prepareMermaidEditor(false);
    }
    this.updateMarkdownStatus(this.currentState.content);
  }

  private schedulePreviewUpdate(content: string) {
    if (this.currentState?.mode === "mermaid") {
      return;
    }
    if (this.previewFrame !== null) {
      cancelAnimationFrame(this.previewFrame);
    }
    this.previewFrame = requestAnimationFrame(() => {
      this.previewFrame = null;
      this.markdownPane.innerHTML = renderMarkdown(content);

      // Apply syntax highlighting to code blocks
      applySyntaxHighlighting(this.markdownPane);

      this.syncPreviewScroll();
      // 设置当前文件路径到 MermaidRenderer
      this.mermaidRenderer.setCurrentFilePath(this.currentEntry?.path ?? null);
      void this.mermaidRenderer.render(this.markdownPane);
    });
  }

  private scheduleTextUpdate(content: string) {
    if (this.previewFrame !== null) {
      cancelAnimationFrame(this.previewFrame);
    }
    this.previewFrame = requestAnimationFrame(() => {
      this.previewFrame = null;

      // 获取当前文件的扩展名用于语法高亮
      const fileName = this.currentEntry?.name || "";
      const extension = fileName.split('.').pop()?.toLowerCase() || "";

      // 为文本内容创建预渲染的HTML
      const html = this.renderTextAsHtml(content, extension);
      this.markdownPane.innerHTML = html;

      // 应用语法高亮
      this.applyTextSyntaxHighlighting();
    });
  }

  private syncPreviewScroll() {
    if (this.markdownMode !== "edit") {
      return;
    }
    const editor = this.deps.editor;
    const preview = this.markdownPane;
    const editorScrollable = editor.scrollHeight - editor.clientHeight;
    const previewScrollable = preview.scrollHeight - preview.clientHeight;
    if (editorScrollable <= 0 || previewScrollable <= 0) {
      return;
    }
    const ratio = editor.scrollTop / editorScrollable;
    preview.scrollTop = ratio * previewScrollable;
  }

  private onEditorInput() {
    if (!this.currentEntry || !this.currentState) {
      return;
    }
    if (this.currentState.mode !== "markdown" && this.currentState.mode !== "mermaid" && this.currentState.mode !== "text") {
      return;
    }

    const value = this.deps.editor.value;
    const mode = this.currentState.mode;
    this.currentState = { mode, content: value };
    this.deps.onStateChange(this.currentEntry, this.currentState);

    if (mode === "markdown") {
      this.schedulePreviewUpdate(value);
    } else if (mode === "text") {
      this.updateTextStatus(value);
      this.scheduleTextUpdate(value);
    } else {
      this.updateMarkdownStatus(value);
    }

    this.applyDirtyState(true, true);
  }

  private updateMarkdownStatus(content: string) {
    if (!this.currentState || (this.currentState.mode !== "markdown" && this.currentState.mode !== "mermaid")) {
      return;
    }
    const lines = content.split(/\r?\n/).length;
    const wordArray = content.trim().split(/\s+/).filter(Boolean);
    const words = wordArray.length;
    const modeLabel = this.markdownMode === "edit" ? "编辑模式" : "预览模式";
    const docLabel = this.currentState.mode === "mermaid" ? "Mermaid" : "Markdown";
    let info = `${docLabel} • ${modeLabel} • ${lines} 行 • ${words} 词`;
    if (this.currentState.mode === "mermaid") {
      if (this.lastMermaidFromCache) {
        info += " • 使用缓存";
      }
      if (this.mermaidPreviewStale) {
        info += " • 预览待更新";
      }
    }
    if (this.dirty) {
      info += " • 已修改";
    }
    this.statusBar.setInfo(info);
  }

  private applyMarkdownLayout() {
    const isTextDocument = this.currentState?.mode === "markdown" || this.currentState?.mode === "mermaid" || this.currentState?.mode === "text";
    const isEditing = this.markdownMode === "edit" && isTextDocument;
    const isBilingual = this.markdownMode === "bilingual" && isTextDocument;

    this.deps.viewerArea.classList.toggle("editing", isEditing);
    this.deps.viewerArea.classList.toggle("bilingual", isBilingual);

    if (isEditing) {
      this.deps.editorPane.classList.remove("hidden");
      this.deps.editorPane.removeAttribute("hidden");
      this.deps.editorPane.style.display = "";
      this.deps.editorPane.setAttribute("aria-hidden", "false");
      this.markdownPane.classList.remove("hidden");
      this.bilingualPane.classList.add("hidden");
    } else if (isBilingual) {
      this.deps.editorPane.classList.add("hidden");
      this.deps.editorPane.setAttribute("hidden", "");
      this.deps.editorPane.style.display = "none";
      this.deps.editorPane.setAttribute("aria-hidden", "true");
      this.markdownPane.classList.remove("hidden");
      this.bilingualPane.classList.remove("hidden");
    } else {
      this.deps.editorPane.classList.add("hidden");
      this.deps.editorPane.setAttribute("hidden", "");
      this.deps.editorPane.style.display = "none";
      this.deps.editorPane.setAttribute("aria-hidden", "true");
      this.bilingualPane.classList.add("hidden");
    }
  }

  private updateModeButtons() {
    this.deps.modeButtons.forEach((button) => {
      const mode = button.dataset.markdownMode;
      const active = mode === this.markdownMode;
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  private setViewerToolsVisible(visible: boolean) {
    if (visible) {
      this.deps.viewerTools.removeAttribute("hidden");
      this.deps.viewerTools.setAttribute("aria-hidden", "false");
    } else {
      this.deps.viewerTools.setAttribute("hidden", "");
      this.deps.viewerTools.setAttribute("aria-hidden", "true");
    }
  }

  private onSvgViewportChange(state: SvgViewportState) {
    if (
      !this.currentEntry ||
      !this.currentState ||
      (this.currentState.mode !== "svg" && this.currentState.mode !== "mermaid")
    ) {
      return;
    }

    const previous = this.currentState.svgState;
    const prevBox = previous?.viewBox;
    const nextBox = state.viewBox;
    if (
      prevBox &&
      Math.abs(prevBox.x - nextBox.x) < 1e-6 &&
      Math.abs(prevBox.y - nextBox.y) < 1e-6 &&
      Math.abs(prevBox.width - nextBox.width) < 1e-6 &&
      Math.abs(prevBox.height - nextBox.height) < 1e-6
    ) {
      return;
    }

    this.currentState = { ...this.currentState, svgState: state };
    this.deps.onStateChange(this.currentEntry, this.currentState);
  }

  private applyDirtyState(nextDirty: boolean, notify: boolean) {
    if (!this.currentEntry) {
      this.dirty = false;
      this.updateSaveButton();
      return;
    }
    if (this.dirty === nextDirty) {
      this.updateMarkdownStatus(this.currentState?.content ?? "");
      this.updateSaveButton();
      return;
    }
    this.dirty = nextDirty;
    if (this.currentState?.mode === "mermaid") {
      if (nextDirty) {
        this.markMermaidPreviewStale();
      } else {
        this.mermaidPreviewStale = false;
      }
    }
    if (notify) {
      this.deps.onDirtyChange(this.currentEntry, nextDirty);
    }
    this.updateMarkdownStatus(this.currentState?.content ?? "");
    this.updateSaveButton();
  }

  private shouldDisableSaveButton() {
    return (
      !this.currentEntry ||
      !this.currentState ||
      (this.currentState.mode !== "markdown" && this.currentState.mode !== "mermaid" && this.currentState.mode !== "text") ||
      !this.dirty
    );
  }

  private updateSaveButton() {
    this.deps.saveButton.disabled = this.shouldDisableSaveButton();
  }

  private detectMode(fileName: string): ViewerMode {
    if (isMermaid(fileName)) return "mermaid";
    if (isMarkdown(fileName)) return "markdown";
    if (isSvg(fileName)) return "svg";
    if (isTextFile(fileName)) return "text";
    return "unsupported";
  }
}
function renderMarkdown(markdown: string) {
  const escapeHtml = (value: string) =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const escapeAttribute = (value: string) =>
    value
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const parseInline = (raw: string) => {
    let result = escapeHtml(raw);
    result = result.replace(/`([^`]+)`/g, (_, code) => `<code>${escapeHtml(code)}</code>`);
    result = result.replace(/\*\*([^*]+)\*\*/g, (_, text) => `<strong>${text}</strong>`);
    result = result.replace(/\*([^*]+)\*/g, (_, text) => `<em>${text}</em>`);
    result = result.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, src) => `<img alt="${escapeAttribute(alt)}" src="${escapeAttribute(src)}" />`);
    result = result.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, text, href) => {
      // Check if it's an anchor link
      if (href.startsWith("#")) {
        return `<a href="${escapeAttribute(href)}" class="md-anchor-link" data-href="${escapeAttribute(href)}">${text}</a>`;
      }

      const isRelative = isRelativeLink(href);
      if (isRelative) {
        // Relative path link - mark it for special handling
        return `<a href="${escapeAttribute(href)}" class="md-relative-link" data-href="${escapeAttribute(href)}">${text}</a>`;
      } else {
        // External link - keep original behavior
        return `<a href="${escapeAttribute(href)}" target="_blank" rel="noopener">${text}</a>`;
      }
    });
    return result;
  };

  // Generate heading ID from text - matches GitHub's heading ID generation
  const generateHeadingId = (text: string) => {
    return text
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')           // Replace spaces with hyphens
      .replace(/[^\u4e00-\u9fa5a-z0-9\-_]/g, ''); // Keep only Chinese, letters, numbers, hyphens, underscores
  };

  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let html = "";
  let inCodeBlock = false;
  let codeLang = "";
  let codeIndent = 0; // Track indentation level of code block
  const codeBuffer: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let paragraph = "";

  const closeParagraph = () => {
    if (paragraph.trim().length > 0) {
      html += `<p>${paragraph}</p>`;
    }
    paragraph = "";
  };

  const closeList = () => {
    if (!listType) return;
    html += listType === "ul" ? "</ul>" : "</ol>";
    listType = null;
  };

  const flushCode = () => {
    const code = codeBuffer.join("\n");
    const language = codeLang.trim().toLowerCase();
    if (language.startsWith("mermaid")) {
      html += `<pre class="mermaid-source" data-mermaid>${escapeHtml(code)}</pre>`;
    } else {
      const langClass = codeLang ? ` class="language-${escapeAttribute(codeLang)}"` : "";
      html += `<pre><code${langClass}>${escapeHtml(code)}</code></pre>`;
    }
    codeBuffer.length = 0;
    codeLang = "";
    codeIndent = 0;
  };

  const pipePlaceholder = "\u0000PIPE\u0000";

  const normalizeTableRow = (row: string) => {
    let trimmed = row.trim();
    if (trimmed.startsWith("|")) {
      trimmed = trimmed.slice(1);
    }
    if (trimmed.endsWith("|")) {
      trimmed = trimmed.slice(0, -1);
    }
    return trimmed;
  };

  const splitTableCells = (row: string) => {
    const normalized = normalizeTableRow(row);
    if (!normalized) {
      return [];
    }
    const escaped = normalized.replace(/\\\|/g, pipePlaceholder);
    return escaped.split("|").map((cell) => cell.split(pipePlaceholder).join("|").trim());
  };

  const isAlignmentSpec = (spec: string) => /^:?-{3,}:?$/.test(spec.trim());

  const alignmentOf = (spec: string) => {
    const trimmed = spec.trim();
    const left = trimmed.startsWith(":");
    const right = trimmed.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    return "left";
  };

  const isTableRow = (row: string) => {
    const trimmed = row.trim();
    if (!trimmed || !trimmed.includes("|")) {
      return false;
    }
    if (/^\s*```/.test(trimmed) || /^\s*~~~/.test(trimmed)) {
      return false;
    }
    return true;
  };

  const tryParseTable = (startIndex: number) => {
    if (startIndex + 1 >= lines.length) {
      return null;
    }

    const headerLine = lines[startIndex];
    const separatorLine = lines[startIndex + 1];
    if (!isTableRow(headerLine) || !isTableRow(separatorLine)) {
      return null;
    }

    const headerCells = splitTableCells(headerLine);
    const separatorCells = splitTableCells(separatorLine);
    if (!headerCells.length || headerCells.length !== separatorCells.length) {
      return null;
    }

    if (!separatorCells.every((cell) => isAlignmentSpec(cell))) {
      return null;
    }

    const aligns = separatorCells.map(alignmentOf);
    const bodyRows: string[][] = [];
    let index = startIndex + 2;
    while (index < lines.length && isTableRow(lines[index])) {
      const cells = splitTableCells(lines[index]);
      if (!cells.length) {
        break;
      }
      bodyRows.push(cells);
      index += 1;
    }

    const thead = `<thead><tr>${headerCells
      .map((cell, cellIndex) => `<th align="${aligns[cellIndex] ?? "left"}">${parseInline(cell)}</th>`)
      .join("")}</tr></thead>`;

    const tbodyRows = bodyRows
      .map((row) => {
        const cells = headerCells.map((_, cellIndex) => row[cellIndex] ?? "");
        const tds = cells
          .map((cell, cellIndex) => `<td align="${aligns[cellIndex] ?? "left"}">${parseInline(cell)}</td>`)
          .join("");
        return `<tr>${tds}</tr>`;
      })
      .join("");

    const htmlTable = `<table class="md-table">${thead}<tbody>${tbodyRows}</tbody></table>`;
    return { html: htmlTable, nextIndex: index };
  };

  for (let index = 0; index < lines.length; index++) {
    const rawLine = lines[index];
    const line = rawLine.trimEnd();
    const trimmed = line.trim(); // Define trimmed early for code block detection

    if (!inCodeBlock) {
      const table = tryParseTable(index);
      if (table) {
        closeParagraph();
        closeList();
        html += table.html;
        index = table.nextIndex - 1;
        continue;
      }
    }

    if (line.startsWith("```") || line.startsWith("~~~") || trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
      // Support both unindented and indented fenced code blocks
      const indent = line.length - line.trimStart().length;
      const fenceLang = trimmed.slice(3).trim();
      if (!inCodeBlock) {
        closeParagraph();
        closeList();
        inCodeBlock = true;
        codeLang = fenceLang;
        codeIndent = indent; // Store the indentation level
      } else {
        flushCode();
        inCodeBlock = false;
      }
      continue;
    }

    if (inCodeBlock) {
      // Remove the code block's indentation from content lines
      let contentLine = rawLine;
      if (codeIndent > 0 && rawLine.startsWith(' '.repeat(codeIndent))) {
        contentLine = rawLine.slice(codeIndent);
      }
      codeBuffer.push(contentLine);
      continue;
    }

    if (trimmed.length === 0) {
      closeParagraph();
      closeList();
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      closeParagraph();
      closeList();
      const level = Math.min(headingMatch[1].length, 6);
      const headingText = headingMatch[2].trim();
      const headingId = generateHeadingId(headingText);
      html += `<h${level} id="${headingId}">${parseInline(headingText)}</h${level}>`;
      continue;
    }

    if (/^(\*|-|_)\1{2,}$/.test(trimmed)) {
      closeParagraph();
      closeList();
      html += "<hr />";
      continue;
    }

    const quoteMatch = trimmed.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      closeParagraph();
      closeList();
      html += `<blockquote>${parseInline(quoteMatch[1])}</blockquote>`;
      continue;
    }

    const orderedMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (orderedMatch) {
      closeParagraph();
      if (listType !== "ol") {
        closeList();
        html += "<ol>";
        listType = "ol";
      }
      html += `<li>${parseInline(orderedMatch[2])}</li>`;
      continue;
    }

    const unorderedMatch = trimmed.match(/^[-*+]\s+(.*)$/);
    if (unorderedMatch) {
      closeParagraph();
      if (listType !== "ul") {
        closeList();
        html += "<ul>";
        listType = "ul";
      }
      html += `<li>${parseInline(unorderedMatch[1])}</li>`;
      continue;
    }

    paragraph += (paragraph ? " " : "") + parseInline(line.trim());
  }

  if (inCodeBlock) {
    flushCode();
  }

  closeParagraph();
  closeList();
  return html;
}

// Apply Prism.js highlighting to code blocks
function applySyntaxHighlighting(container: HTMLElement) {
  console.log('🔍 Prism Syntax Highlighting - Starting...');

  // Find all code blocks that are not Mermaid
  const codeBlocks = container.querySelectorAll('pre code[class*="language-"]');
  console.log(`📝 Found ${codeBlocks.length} code blocks to process`);

  codeBlocks.forEach((block, index) => {
    const pre = block.parentElement;
    const language = block.className.match(/language-(\w+)/)?.[1] || 'unknown';

    console.log(`🔧 Processing code block ${index + 1}: language="${language}"`);

    if (pre && !pre.classList.contains('mermaid-source')) {
      // 不添加 line-numbers 类，因为我们使用自定义的行号 gutter
      // block.classList.add('line-numbers');

      // Add Chinese copy button text attributes to pre element
      pre.setAttribute('data-prismjs-copy', '复制');
      pre.setAttribute('data-prismjs-copy-success', '已复制！');
      pre.setAttribute('data-prismjs-copy-error', '复制失败');

      console.log(`✅ Prepared ${language} code block for Prism processing`);
    } else {
      console.log(`⏭️ Skipping Mermaid or invalid code block`);
    }
  });

  // Apply syntax highlighting using Prism.highlightAll (this will trigger line numbers and toolbar plugins)
  if (Prism && Prism.highlightAll) {
    console.log('🎨 Applying Prism.highlightAll...');
    Prism.highlightAll();
    console.log('✅ Prism highlighting completed');
  } else {
    console.error('❌ Prism or Prism.highlightAll not available');
    console.log('Prism object:', Prism);
    console.log('highlightAll method:', Prism?.highlightAll);
  }
}
