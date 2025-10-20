import { invoke } from "@tauri-apps/api/core";
import type { FsEntry, MarkdownViewMode, SvgViewportState, ViewerMode, ViewerState } from "../core/types";
import { SvgViewport } from "./svgViewport";
import { StatusBar } from "./statusBar";
import type { Notification } from "./notification";
import { isMarkdown, isSvg } from "../core/utils/fileType";

export interface MermaidRendererLike {
  render(container: HTMLElement): Promise<void>;
}

export class FileViewer {
  private currentEntry: FsEntry | null = null;
  private currentState: ViewerState | null = null;
  private markdownMode: MarkdownViewMode = "preview";
  private previewFrame: number | null = null;
  private dirty = false;

  constructor(
    private markdownPane: HTMLElement,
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
        if (mode === "preview" || mode === "edit") {
          this.setMarkdownMode(mode);
        }
      });
    });

    this.deps.editor.addEventListener("input", () => this.onEditorInput());
    this.deps.editor.addEventListener("scroll", () => this.syncPreviewScroll());
    this.deps.saveButton.addEventListener("click", () => {
      void this.save();
    });

    this.applyMarkdownLayout();
    this.updateModeButtons();
    this.setViewerToolsVisible(false);
    this.updateSaveButton();
    this.svgViewport.setStateChangeHandler((state) => this.onSvgViewportChange(state));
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
    if (this.currentState.mode === "markdown") {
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
    this.applyMarkdownLayout();
    if (this.currentState?.mode === "markdown") {
      this.updateMarkdownStatus(this.currentState.content);
      if (this.markdownMode === "edit") {
        this.syncPreviewScroll();
      }
    }
  }

  async save(): Promise<boolean> {
    if (!this.currentEntry || !this.currentState || this.currentState.mode !== "markdown") {
      this.notifier.show("当前没有可保存的 Markdown 文件");
      return false;
    }

    const content = this.deps.editor.value;
    const previousDisabled = this.deps.saveButton.disabled;
    this.deps.saveButton.disabled = true;

    try {
      await invoke("write_file", { path: this.currentEntry.path, content });
      this.currentState = { mode: "markdown", content };
      this.deps.onStateChange(this.currentEntry, this.currentState);
      this.applyDirtyState(false, true);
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

    this.currentEntry = entry;
    this.currentState = { content, mode };

    switch (mode) {
      case "markdown":
        this.showMarkdown(content, resetScroll);
        this.currentState.svgState = undefined;
        break;
      case "svg":
        this.showSvg(content, options.svgState);
        this.currentState.svgState = this.svgViewport.getState();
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
    this.statusBar.setZoom("—");
    this.setViewerToolsVisible(true);
    this.applyMarkdownLayout();
    this.updateMarkdownStatus(content);
    if (this.markdownMode === "edit") {
      this.syncPreviewScroll();
    }
    this.updateSaveButton();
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
      this.svgViewport.loadSvg(content, initialState);
      const sizeKb = (content.length / 1024).toFixed(1);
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
      this.statusBar.setInfo(`SVG • ${dimensionInfo} • ${sizeKb} KB`);
    } catch (error) {
      console.error(error);
      this.notifier.show(`SVG 加载失败：${(error as Error).message ?? error}`);
      this.showUnsupported();
      return;
    }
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
    this.markdownPane.innerHTML = renderMarkdown(content);
    if (resetScroll) {
      this.markdownPane.scrollTo({ top: 0 });
    }
    void this.mermaidRenderer.render(this.markdownPane);
  }

  private schedulePreviewUpdate(content: string) {
    if (this.previewFrame !== null) {
      cancelAnimationFrame(this.previewFrame);
    }
    this.previewFrame = requestAnimationFrame(() => {
      this.previewFrame = null;
      this.markdownPane.innerHTML = renderMarkdown(content);
      this.syncPreviewScroll();
      void this.mermaidRenderer.render(this.markdownPane);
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
    if (!this.currentEntry || !this.currentState || this.currentState.mode !== "markdown") {
      return;
    }

    const value = this.deps.editor.value;
    this.currentState = { mode: "markdown", content: value };
    this.deps.onStateChange(this.currentEntry, this.currentState);
    this.schedulePreviewUpdate(value);
    this.updateMarkdownStatus(value);
    this.applyDirtyState(true, true);
  }

  private updateMarkdownStatus(content: string) {
    if (!this.currentState || this.currentState.mode !== "markdown") {
      return;
    }
    const lines = content.split(/\r?\n/).length;
    const wordArray = content.trim().split(/\s+/).filter(Boolean);
    const words = wordArray.length;
    const modeLabel = this.markdownMode === "edit" ? "编辑模式" : "预览模式";
    let info = `Markdown • ${modeLabel} • ${lines} 行 • ${words} 词`;
    if (this.dirty) {
      info += " • 已修改";
    }
    this.statusBar.setInfo(info);
  }

  private applyMarkdownLayout() {
    const isEditing = this.markdownMode === "edit" && this.currentState?.mode === "markdown";
    this.deps.viewerArea.classList.toggle("editing", isEditing);

    if (isEditing) {
      this.deps.editorPane.classList.remove("hidden");
      this.deps.editorPane.removeAttribute("hidden");
      this.deps.editorPane.style.display = "";
      this.deps.editorPane.setAttribute("aria-hidden", "false");
      this.markdownPane.classList.remove("hidden");
    } else {
      this.deps.editorPane.classList.add("hidden");
      this.deps.editorPane.setAttribute("hidden", "");
      this.deps.editorPane.style.display = "none";
      this.deps.editorPane.setAttribute("aria-hidden", "true");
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
    if (!this.currentEntry || !this.currentState || this.currentState.mode !== "svg") {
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
    if (notify) {
      this.deps.onDirtyChange(this.currentEntry, nextDirty);
    }
    this.updateMarkdownStatus(this.currentState?.content ?? "");
    this.updateSaveButton();
  }

  private shouldDisableSaveButton() {
    return !this.currentEntry || !this.currentState || this.currentState.mode !== "markdown" || !this.dirty;
  }

  private updateSaveButton() {
    this.deps.saveButton.disabled = this.shouldDisableSaveButton();
  }

  private detectMode(fileName: string): ViewerMode {
    if (isMarkdown(fileName)) return "markdown";
    if (isSvg(fileName)) return "svg";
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
    result = result.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, text, href) => `<a href="${escapeAttribute(href)}" target="_blank" rel="noopener">${text}</a>`);
    return result;
  };

  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let html = "";
  let inCodeBlock = false;
  let codeLang = "";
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
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    if (line.startsWith("```") || line.startsWith("~~~")) {
      const fenceLang = line.slice(3).trim();
      if (!inCodeBlock) {
        closeParagraph();
        closeList();
        inCodeBlock = true;
        codeLang = fenceLang;
      } else {
        flushCode();
        inCodeBlock = false;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBuffer.push(rawLine);
      continue;
    }

    const trimmed = line.trim();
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
      html += `<h${level}>${parseInline(headingMatch[2].trim())}</h${level}>`;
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
