/// <reference types="vite/client" />

import { invoke } from "@tauri-apps/api/core";
import type { DragDropEvent } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";

type EntryKind = "file" | "directory";

interface FsEntry {
  name: string;
  path: string;
  kind: EntryKind;
}

type ViewerMode = "markdown" | "svg" | "unsupported";

interface SvgViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SvgViewportState {
  viewBox: SvgViewBox;
}

interface SvgBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ViewerState {
  mode: ViewerMode;
  content: string;
  svgState?: SvgViewportState;
}

type ExplorerSelectHandler = (entry: FsEntry) => void;

const openFolderBtn = document.getElementById("open-folder-btn") as HTMLButtonElement | null;
const refreshButton = document.getElementById("refresh-file-btn") as HTMLButtonElement | null;
const currentFolderLabel = document.getElementById("current-folder") as HTMLElement | null;
const currentFileLabel = document.getElementById("current-file-label") as HTMLElement | null;
const editorTabsContainer = document.getElementById("editor-tabs") as HTMLElement | null;
const statusFileEl = document.getElementById("status-file") as HTMLElement | null;
const statusInfoEl = document.getElementById("status-info") as HTMLElement | null;
const statusZoomEl = document.getElementById("status-zoom") as HTMLElement | null;
const editorActions = document.querySelector(".editor-actions") as HTMLElement | null;
const dropOverlay = document.getElementById("drop-overlay") as HTMLElement | null;
const viewerArea = document.getElementById("viewer-area") as HTMLElement | null;
const viewerTools = document.getElementById("viewer-tools") as HTMLElement | null;
const markdownEditorPane = document.getElementById("markdown-editor-pane") as HTMLElement | null;
const markdownEditor = document.getElementById("markdown-editor") as HTMLTextAreaElement | null;
const markdownModeToggle = document.getElementById("markdown-mode-toggle") as HTMLElement | null;
const markdownModeButtons = markdownModeToggle
  ? markdownModeToggle.querySelectorAll<HTMLButtonElement>("[data-markdown-mode]")
  : null;
const saveFileButton = document.getElementById("save-file-btn") as HTMLButtonElement | null;
const startupScreenEl = document.getElementById("startup-screen") as HTMLElement | null;
const startupOpenButton = document.getElementById("startup-open-folder-btn") as HTMLButtonElement | null;
const startupHistoryList = document.getElementById("startup-history-list") as HTMLElement | null;
const startupHistoryEmpty = document.getElementById("startup-history-empty") as HTMLElement | null;

let workspaceRootPath: string | null = null;

let historyStore: HistoryStore;
let startupScreenManager: StartupScreen;
let selectingFolder = false;


const explorerTree = document.getElementById("explorer-tree") as HTMLElement | null;
const markdownPane = document.getElementById("markdown-viewer") as HTMLElement | null;
const svgPane = document.getElementById("svg-viewer") as HTMLElement | null;
const emptyState = document.getElementById("empty-state") as HTMLElement | null;
const svgContainer = document.querySelector("#svg-viewer .svg-container") as HTMLElement | null;
const svgCanvas = document.querySelector("#svg-viewer .svg-canvas") as HTMLElement | null;

if (
  !explorerTree ||
  !markdownPane ||
  !svgPane ||
  !emptyState ||
  !svgContainer ||
  !svgCanvas ||
  !editorTabsContainer ||
  !statusFileEl ||
  !statusInfoEl ||
  !statusZoomEl ||
  !dropOverlay ||
  !viewerArea ||
  !viewerTools ||
  !markdownEditorPane ||
  !markdownEditor ||
  !markdownModeToggle ||
  !markdownModeButtons ||
  markdownModeButtons.length < 2 ||
  !saveFileButton ||
  !editorActions ||
  !startupScreenEl ||
  !startupOpenButton ||
  !startupHistoryList ||
  !startupHistoryEmpty
) {
  throw new Error("关键界面元素缺失，无法初始化应用。");
}

type MarkdownViewMode = "preview" | "edit";

class Notification {
  private timer: number | null = null;
  private element: HTMLElement | null = null;

  show(message: string, duration = 3200) {
    if (this.element) {
      this.element.remove();
    }

    const node = document.createElement("div");
    node.className = "notification";
    node.textContent = message;
    document.body.appendChild(node);
    this.element = node;

    if (this.timer !== null) {
      window.clearTimeout(this.timer);
    }

    this.timer = window.setTimeout(() => {
      node.remove();
      this.element = null;
      this.timer = null;
    }, duration);
  }
}

interface HistoryRecord {
  path: string;
  name: string;
  lastOpenedAt: string;
}

interface HistoryItem extends HistoryRecord {
  missing?: boolean;
}

class HistoryStore {
  private entries: HistoryRecord[] = [];
  private initialized = false;
  private loadingPromise: Promise<void> | null = null;

  constructor(private notifier: Notification) {}

  async load() {
    await this.ensureLoaded();
    return this.getEntries();
  }

  getEntries() {
    return [...this.entries];
  }

  async record(path: string, name: string) {
    await this.ensureLoaded();
    const key = normalizePathForComparison(path);
    const now = new Date().toISOString();
    const displayName = name && name.trim().length > 0 ? name : extractName(path);
    const index = this.entries.findIndex((entry) => normalizePathForComparison(entry.path) === key);
    if (index >= 0) {
      this.entries[index] = { path, name: displayName, lastOpenedAt: now };
    } else {
      this.entries.push({ path, name: displayName, lastOpenedAt: now });
    }
    this.sortEntries();
    await this.persist();
  }

  async remove(path: string) {
    await this.ensureLoaded();
    const key = normalizePathForComparison(path);
    const next = this.entries.filter((entry) => normalizePathForComparison(entry.path) !== key);
    if (next.length === this.entries.length) {
      return false;
    }
    this.entries = next;
    await this.persist();
    return true;
  }

  private async ensureLoaded() {
    if (this.initialized) {
      if (this.loadingPromise) {
        await this.loadingPromise;
      }
      return;
    }
    if (!this.loadingPromise) {
      this.loadingPromise = this.fetchEntries();
    }
    await this.loadingPromise;
  }

  private async fetchEntries() {
    try {
      const result = await invoke<HistoryRecord[] | null>("load_history");
      if (Array.isArray(result)) {
        this.entries = result
          .map((entry) => this.sanitizeEntry(entry))
          .filter((entry): entry is HistoryRecord => entry !== null);
        this.sortEntries();
      } else {
        this.entries = [];
      }
    } catch (error) {
      console.error("加载历史记录失败", error);
      this.entries = [];
      this.notifier.show("加载历史记录失败");
    } finally {
      this.initialized = true;
      this.loadingPromise = null;
    }
  }

  private sanitizeEntry(entry: HistoryRecord | null | undefined): HistoryRecord | null {
    if (!entry || typeof entry.path !== "string" || entry.path.trim().length === 0) {
      return null;
    }
    const name = typeof entry.name === "string" && entry.name.trim().length > 0 ? entry.name : extractName(entry.path);
    const timestamp =
      typeof entry.lastOpenedAt === "string" && !Number.isNaN(Date.parse(entry.lastOpenedAt))
        ? entry.lastOpenedAt
        : new Date(0).toISOString();
    return {
      path: entry.path,
      name,
      lastOpenedAt: timestamp,
    };
  }

  normalizeEntry(entry: HistoryRecord): HistoryRecord {
    const sanitized = this.sanitizeEntry(entry);
    if (sanitized) {
      return sanitized;
    }
    return {
      path: entry.path,
      name: typeof entry.name === "string" && entry.name.trim().length > 0 ? entry.name : extractName(entry.path),
      lastOpenedAt:
        typeof entry.lastOpenedAt === "string" && !Number.isNaN(Date.parse(entry.lastOpenedAt))
          ? entry.lastOpenedAt
          : new Date(0).toISOString(),
    };
  }

  private getTimestamp(value: string) {
    const time = Date.parse(value);
    return Number.isNaN(time) ? 0 : time;
  }

  private sortEntries() {
    this.entries.sort((a, b) => this.getTimestamp(b.lastOpenedAt) - this.getTimestamp(a.lastOpenedAt));
  }

  private async persist() {
    try {
      await invoke("save_history", { entries: this.entries });
    } catch (error) {
      console.error("保存历史记录失败", error);
      this.notifier.show("保存历史记录失败");
    }
  }
}

class StartupScreen {
  private openFolderFlow: (() => Promise<void>) | null = null;
  private openWorkspaceHandler: ((path: string) => Promise<void>) | null = null;
  private visible = !this.element.classList.contains("startup-screen-hidden");
  private opening = false;

  constructor(
    private element: HTMLElement,
    private historyList: HTMLElement,
    private historyEmpty: HTMLElement,
    private openButton: HTMLButtonElement,
    private notifier: Notification,
    private historyStore: HistoryStore,
  ) {
    this.openButton.addEventListener("click", (event) => {
      event.preventDefault();
      void this.triggerOpenFlow();
    });
    this.setupDragGuards();
  }

  setOpenFolderFlow(handler: () => Promise<void>) {
    this.openFolderFlow = handler;
  }

  setOpenWorkspaceHandler(handler: (path: string) => Promise<void>) {
    this.openWorkspaceHandler = handler;
  }

  async initialize() {
    await this.refreshHistory();
    this.show();
  }

  show() {
    this.visible = true;
    this.element.classList.remove("startup-screen-hidden");
    this.element.setAttribute("aria-hidden", "false");
  }

  hide() {
    if (!this.visible) {
      return;
    }
    this.visible = false;
    this.element.classList.add("startup-screen-hidden");
    this.element.setAttribute("aria-hidden", "true");
  }

  async refreshHistory() {
    const entries = await this.historyStore.load();
    if (!Array.isArray(entries)) {
      this.renderHistory([]);
      return;
    }
    const validEntries = entries
      .filter((entry): entry is HistoryRecord => this.isValidRecord(entry))
      .map((entry) => this.historyStore.normalizeEntry(entry));
    const checks = await Promise.all(
      validEntries.map(async (entry) => {
        const exists = await this.checkDirectory(entry.path);
        return { ...entry, missing: !exists } as HistoryItem;
      }),
    );
    this.renderHistory(checks);
  }

  async handleHistoryOpen(entry: HistoryItem) {
    if (!this.openWorkspaceHandler) {
      return;
    }
    const exists = await this.checkDirectory(entry.path);
    if (!exists) {
      this.notifier.show("文件夹不存在");
      const shouldRemove = window.confirm("文件夹不存在，是否从历史记录中移除？");
      if (shouldRemove) {
        await this.historyStore.remove(entry.path);
        await this.refreshHistory();
      } else {
        await this.refreshHistory();
      }
      return;
    }
    await this.openWorkspaceHandler(entry.path);
  }

  async handleHistoryRemove(path: string) {
    const removed = await this.historyStore.remove(path);
    if (removed) {
      this.notifier.show("已移除历史记录");
      await this.refreshHistory();
    }
  }

  async handleWorkspaceOpened() {
    this.setOpening(false);
    this.hide();
    await this.refreshHistory();
  }

  private async checkDirectory(path: string) {
    try {
      const info = await invoke<FsEntry>("path_info", { path });
      return info.kind === "directory";
    } catch (error) {
      return false;
    }
  }

  private renderHistory(items: HistoryItem[]) {
    this.historyList.innerHTML = "";
    if (items.length === 0) {
      this.historyEmpty.removeAttribute("hidden");
      this.historyList.setAttribute("hidden", "true");
      return;
    }
    this.historyEmpty.setAttribute("hidden", "true");
    this.historyList.removeAttribute("hidden");

    for (const item of items) {
      const row = document.createElement("div");
      row.className = "startup-history-item" + (item.missing ? " is-missing" : "");
      row.setAttribute("role", "listitem");

      const openButton = document.createElement("button");
      openButton.type = "button";
      openButton.className = "startup-history-entry";

      const nameEl = document.createElement("span");
      nameEl.className = "startup-history-name";
      nameEl.textContent = item.name;

      const pathEl = document.createElement("span");
      pathEl.className = "startup-history-path";
      pathEl.textContent = item.path;

      const metaEl = document.createElement("span");
      metaEl.className = "startup-history-meta";
      metaEl.textContent = item.missing ? "文件夹不存在" : this.formatTimestamp(item.lastOpenedAt);

      openButton.appendChild(nameEl);
      openButton.appendChild(pathEl);
      openButton.appendChild(metaEl);

      openButton.addEventListener("click", () => {
        void this.handleHistoryOpen(item);
      });

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "startup-history-remove";
      removeButton.title = `移除 ${item.name}`;
      removeButton.setAttribute("aria-label", `移除 ${item.name}`);
      removeButton.textContent = "×";
      removeButton.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        void this.handleHistoryRemove(item.path);
      });

      row.appendChild(openButton);
      row.appendChild(removeButton);
      this.historyList.appendChild(row);
    }
  }

  private formatTimestamp(iso: string) {
    const parsed = Date.parse(iso);
    if (Number.isNaN(parsed)) {
      return "";
    }
    try {
      return new Intl.DateTimeFormat("zh-CN", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(parsed));
    } catch (error) {
      return new Date(parsed).toLocaleString();
    }
  }

  private async triggerOpenFlow() {
    if (!this.openFolderFlow || this.opening) {
      return;
    }
    this.setOpening(true);
    try {
      await this.openFolderFlow();
    } catch (error) {
      console.error("打开文件夹流程失败", error);
      this.notifier.show("打开文件夹失败，请重试");
    } finally {
      this.setOpening(false);
    }
  }

  private setOpening(state: boolean) {
    this.opening = state;
    this.openButton.disabled = state;
    this.element.classList.toggle("startup-opening", state);
  }

  private setupDragGuards() {
    const block = (event: DragEvent) => {
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "copy";
      }
      event.preventDefault();
      event.stopPropagation();
    };
    this.element.addEventListener("dragenter", block, true);
    this.element.addEventListener("dragover", block, true);
    this.element.addEventListener("dragleave", block, true);
    this.element.addEventListener("drop", block, true);
  }

  private isValidRecord(record: unknown): record is HistoryRecord {
    if (!record || typeof record !== "object") {
      return false;
    }
    const candidate = record as Partial<HistoryRecord>;
    return typeof candidate.path === "string" && candidate.path.trim().length > 0;
  }
}

class StatusBar {
  constructor(
    private fileEl: HTMLElement,
    private infoEl: HTMLElement,
    private zoomEl: HTMLElement,
  ) {}

  setFile(value: string) {
    this.fileEl.textContent = value;
  }

  setInfo(value: string) {
    this.infoEl.textContent = value;
  }

  setZoom(value: string) {
    this.zoomEl.textContent = value;
  }

  reset() {
    this.setFile("未打开文件");
    this.setInfo("Ready");
    this.setZoom("100%");
  }
}

class SvgViewport {
  private svgElement: SVGSVGElement | null = null;
  private svgContentGroup: SVGGElement | null = null;
  private baseViewBox: SvgViewBox | null = null;
  private currentViewBox: SvgViewBox | null = null;
  private intrinsicViewBox: SvgViewBox | null = null;
  private minWidth = 0.001;
  private maxWidth = Number.POSITIVE_INFINITY;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private stateChangeHandler: (state: SvgViewportState) => void = () => {};

  constructor(
    private container: HTMLElement,
    private canvas: HTMLElement,
    private onZoomChange: (scale: number) => void,
  ) {
    this.bindEvents();
  }

  reset() {
    if (this.baseViewBox) {
      this.applyViewBox(this.baseViewBox, true);
    }
  }

  loadSvg(svgText: string, initialState?: SvgViewportState) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, "image/svg+xml");
    const parserError = doc.querySelector("parsererror");
    if (parserError) {
      throw new Error("无法解析 SVG 文件。");
    }

    const svgElement = doc.documentElement;
    svgElement.querySelectorAll("script").forEach((script) => script.remove());

    this.canvas.replaceChildren(svgElement);
    this.svgElement = svgElement instanceof SVGSVGElement ? svgElement : null;
    this.svgContentGroup = null;
    this.intrinsicViewBox = null;

    if (this.svgElement) {
      this.intrinsicViewBox = this.extractViewBox(this.svgElement);
      this.svgElement.removeAttribute("width");
      this.svgElement.removeAttribute("height");
      this.svgElement.style.removeProperty("width");
      this.svgElement.style.removeProperty("height");
      this.svgElement.style.maxWidth = "none";
      this.svgElement.style.maxHeight = "none";
      this.svgElement.style.background = "transparent";
      this.svgElement.style.backgroundColor = "transparent";
      this.svgElement.style.width = "100%";
      this.svgElement.style.height = "100%";

      const namespace = "http://www.w3.org/2000/svg";
      const wrapper = document.createElementNS(namespace, "g");
      wrapper.setAttribute("data-svg-viewport", "true");

      const children = Array.from(this.svgElement.childNodes);
      this.svgElement.replaceChildren();
      for (const node of children) {
        if (node instanceof SVGDefsElement) {
          this.svgElement.appendChild(node);
        } else {
          wrapper.appendChild(node);
        }
      }

      this.svgElement.appendChild(wrapper);
      this.svgContentGroup = wrapper;
      if (!this.svgElement.hasAttribute("preserveAspectRatio")) {
        this.svgElement.setAttribute("preserveAspectRatio", "xMidYMid meet");
      }
    }

    const contentBox = this.getContentBoundingBox();
    const combinedBox = this.combineViewBoxes(this.intrinsicViewBox, contentBox);
    const baseSource = combinedBox ?? this.intrinsicViewBox ?? contentBox ?? { x: 0, y: 0, width: 100, height: 100 };
    const normalizedBase = this.ensurePositiveDimensions(baseSource);
    if (import.meta.env?.DEV) {
      console.debug("[SvgViewport] base bounds", {
        intrinsic: this.intrinsicViewBox,
        content: contentBox,
        combined: combinedBox,
        normalized: normalizedBase,
      });
    }
    this.baseViewBox = normalizedBase;
    this.minWidth = normalizedBase.width / 100;
    this.maxWidth = normalizedBase.width * 100;

    const defaultViewBox = initialState
      ? this.normalizeViewBox(initialState.viewBox)
      : this.createInitialViewBox(normalizedBase);

    this.applyViewBox(defaultViewBox, true);
  }

  getSvgElement(): SVGSVGElement | null {
    return this.svgElement;
  }

  getState(): SvgViewportState {
    if (this.currentViewBox) {
      return { viewBox: { ...this.currentViewBox } };
    }
    if (this.baseViewBox) {
      return { viewBox: { ...this.baseViewBox } };
    }
    return { viewBox: { x: 0, y: 0, width: 100, height: 100 } };
  }

  getBaseViewBox(): SvgViewBox | null {
    return this.baseViewBox ? { ...this.baseViewBox } : null;
  }

  setStateChangeHandler(handler: (state: SvgViewportState) => void) {
    this.stateChangeHandler = handler;
  }

  private bindEvents() {
    this.container.addEventListener("wheel", (event) => this.onWheel(event), {
      passive: false,
    });
    this.container.addEventListener("contextmenu", (event) => event.preventDefault());
    this.container.addEventListener("mousedown", (event) => this.onMouseDown(event));
    window.addEventListener("mousemove", (event) => this.onMouseMove(event));
    window.addEventListener("mouseup", () => this.stopDrag());
  }

  private onWheel(event: WheelEvent) {
    if (!this.currentViewBox) {
      return;
    }

    event.preventDefault();
    const factor = event.deltaY < 0 ? 1 / 1.12 : 1.12;
    const { tx, ty } = this.getEventRatios(event.clientX, event.clientY);
    this.zoomAt(tx, ty, factor);
  }

  private onMouseDown(event: MouseEvent) {
    if (event.button !== 2) {
      return;
    }

    event.preventDefault();
    this.dragging = true;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
  }

  private onMouseMove(event: MouseEvent) {
    if (!this.dragging || !this.currentViewBox) {
      return;
    }

    event.preventDefault();
    const deltaX = event.clientX - this.lastX;
    const deltaY = event.clientY - this.lastY;
    this.panBy(deltaX, deltaY);
    this.lastX = event.clientX;
    this.lastY = event.clientY;
  }

  private stopDrag() {
    this.dragging = false;
  }

  private zoomAt(ratioX: number, ratioY: number, factor: number) {
    if (!this.currentViewBox) {
      return;
    }

    const newWidth = clamp(this.currentViewBox.width * factor, this.minWidth, this.maxWidth);
    const scaleRatio = newWidth / this.currentViewBox.width;
    const newHeight = this.currentViewBox.height * scaleRatio;

    const clampedX = clamp(ratioX, 0, 1);
    const clampedY = clamp(ratioY, 0, 1);
    const focusX = this.currentViewBox.x + clampedX * this.currentViewBox.width;
    const focusY = this.currentViewBox.y + clampedY * this.currentViewBox.height;

    const newX = focusX - clampedX * newWidth;
    const newY = focusY - clampedY * newHeight;

    this.applyViewBox({ x: newX, y: newY, width: newWidth, height: newHeight });
  }

  private panBy(deltaXpx: number, deltaYpx: number) {
    if (!this.currentViewBox) {
      return;
    }

    const rect = this.container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    const deltaX = (-deltaXpx / rect.width) * this.currentViewBox.width;
    const deltaY = (-deltaYpx / rect.height) * this.currentViewBox.height;

    this.applyViewBox({
      x: this.currentViewBox.x + deltaX,
      y: this.currentViewBox.y + deltaY,
      width: this.currentViewBox.width,
      height: this.currentViewBox.height,
    });
  }

  private applyViewBox(viewBox: SvgViewBox, notify = true) {
    if (!this.svgElement) {
      return;
    }

    const normalized = this.normalizeViewBox(viewBox);
    this.currentViewBox = normalized;
    this.svgElement.setAttribute(
      "viewBox",
      `${normalized.x} ${normalized.y} ${normalized.width} ${normalized.height}`,
    );

    if (notify) {
      this.emitStateChange();
    }
  }

  private createInitialViewBox(base: SvgViewBox): SvgViewBox {
    return { ...base };
  }

  private normalizeViewBox(viewBox: SvgViewBox): SvgViewBox {
    const baseWidth = this.baseViewBox?.width ?? 1;
    const baseHeight = this.baseViewBox?.height ?? 1;
    const rawWidth = Number.isFinite(viewBox.width) && viewBox.width > 0 ? viewBox.width : this.minWidth;
    const ratioSource = Number.isFinite(viewBox.height) && viewBox.height > 0 ? viewBox.height / rawWidth : baseHeight / baseWidth;
    const clampedWidth = clamp(rawWidth, this.minWidth, this.maxWidth);
    const height = Math.max(clampedWidth * (ratioSource || 1), this.minWidth * 0.5);
    return {
      x: Number.isFinite(viewBox.x) ? viewBox.x : 0,
      y: Number.isFinite(viewBox.y) ? viewBox.y : 0,
      width: clampedWidth,
      height,
    };
  }

  private ensurePositiveDimensions(box: SvgViewBox): SvgViewBox {
    const width = box.width <= 0 ? 100 : box.width;
    const height = box.height <= 0 ? width : box.height;
    return { x: box.x, y: box.y, width, height };
  }

  private extractViewBox(element: SVGSVGElement): SvgViewBox | null {
    const viewBox = element.viewBox?.baseVal;
    if (
      viewBox &&
      Number.isFinite(viewBox.width) &&
      Number.isFinite(viewBox.height) &&
      (viewBox.width > 0 || viewBox.height > 0)
    ) {
      return { x: viewBox.x, y: viewBox.y, width: viewBox.width, height: viewBox.height };
    }
    return null;
  }

  private combineViewBoxes(primary: SvgViewBox | null, secondary: SvgViewBox | null): SvgViewBox | null {
    if (!primary && !secondary) {
      return null;
    }
    if (!primary) {
      return secondary ? { ...secondary } : null;
    }
    if (!secondary) {
      return { ...primary };
    }

    const minX = Math.min(primary.x, secondary.x);
    const minY = Math.min(primary.y, secondary.y);
    const maxX = Math.max(primary.x + primary.width, secondary.x + secondary.width);
    const maxY = Math.max(primary.y + primary.height, secondary.y + secondary.height);

    const width = maxX - minX;
    const height = maxY - minY;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return { x: minX, y: minY, width: Math.max(width, 1), height: Math.max(height, 1) };
    }

    return { x: minX, y: minY, width, height };
  }

  private getEventRatios(clientX: number, clientY: number) {
    const rect = this.container.getBoundingClientRect();
    const tx = rect.width > 0 ? (clientX - rect.left) / rect.width : 0.5;
    const ty = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
    return { tx, ty };
  }

  private emitStateChange() {
    if (!this.currentViewBox || !this.baseViewBox) {
      this.onZoomChange(1);
      return;
    }
    const zoom = this.baseViewBox.width / this.currentViewBox.width;
    this.onZoomChange(zoom);
    this.stateChangeHandler({ viewBox: { ...this.currentViewBox } });
  }

  private getContentBoundingBox(): SvgBoundingBox | null {
    const target = this.svgContentGroup ?? this.svgElement;
    if (!target) {
      return null;
    }

    try {
      const box = target.getBBox();
      if (
        Number.isFinite(box.width) &&
        Number.isFinite(box.height) &&
        (box.width > 0 || box.height > 0)
      ) {
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      }
    } catch {
      // ignore and fallback
    }

    const svgTarget = target instanceof SVGSVGElement ? target : null;
    const viewBox = svgTarget?.viewBox?.baseVal;
    if (
      viewBox &&
      Number.isFinite(viewBox.width) &&
      Number.isFinite(viewBox.height) &&
      (viewBox.width > 0 || viewBox.height > 0)
    ) {
      return { x: viewBox.x, y: viewBox.y, width: viewBox.width, height: viewBox.height };
    }

    const width = this.parseDimension(target.getAttribute("width"));
    const height = this.parseDimension(target.getAttribute("height"));
    if (width !== null && height !== null) {
      return { x: 0, y: 0, width, height };
    }

    return null;
  }

  private parseDimension(value: string | null): number | null {
    if (!value) {
      return null;
    }

    const parsed = Number.parseFloat(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return null;
    }

    return parsed;
  }

  applyState(state: SvgViewportState, silent = false) {
    this.applyViewBox(state.viewBox, !silent);
  }
}

class FileViewer {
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

  async open(entry: FsEntry): Promise<ViewerState | null> {
    try {
      const content = await invoke<string>("read_file", { path: entry.path });
      return this.display(entry, content, undefined, { dirty: false, resetScroll: true, notifyDirty: true });
    } catch (error) {
      console.error(error);
      notifier.show(`读取文件失败：${(error as Error).message ?? error}`);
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
      notifier.show(`重新加载文件失败：${(error as Error).message ?? error}`);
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
      notifier.show("当前没有可保存的 Markdown 文件");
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
      notifier.show(`已保存文件：${this.currentEntry.name}`);
      return true;
    } catch (error) {
      console.error(error);
      notifier.show(`保存文件失败：${(error as Error).message ?? error}`);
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
      notifier.show(`SVG 加载失败：${(error as Error).message ?? error}`);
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
    void mermaidRenderer.render(this.markdownPane);
  }

  private schedulePreviewUpdate(content: string) {
    if (this.previewFrame !== null) {
      cancelAnimationFrame(this.previewFrame);
    }
    this.previewFrame = requestAnimationFrame(() => {
      this.previewFrame = null;
      this.markdownPane.innerHTML = renderMarkdown(content);
      this.syncPreviewScroll();
      void mermaidRenderer.render(this.markdownPane);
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

class Explorer {
  private selectedNode: HTMLElement | null = null;
  private loadedDirs = new Set<string>();

  constructor(
    private container: HTMLElement,
    private onSelect: ExplorerSelectHandler,
  ) {}

  async loadRoot(path: string) {
    this.container.innerHTML = "";
    this.selectedNode = null;
    this.loadedDirs.clear();

    const rootEntry: FsEntry = {
      name: extractName(path),
      path,
      kind: "directory",
    };

    const rootNode = this.createNode(rootEntry, 0);
    rootNode.dataset.root = "true";
    rootNode.dataset.expanded = "true";
    this.container.appendChild(rootNode);

    const childContainer = this.createChildrenContainer();
    childContainer.classList.remove("hidden");
    this.container.appendChild(childContainer);
    await this.populateDirectory(rootEntry, childContainer, 1);
  }

  private createChildrenContainer() {
    const container = document.createElement("div");
    container.className = "tree-children hidden";
    return container;
  }

  private async populateDirectory(entry: FsEntry, wrapper: HTMLElement, depth: number) {
    try {
      const entries = await invoke<FsEntry[]>("read_directory", { path: entry.path });
      wrapper.innerHTML = "";
      const fragment = document.createDocumentFragment();

      for (const child of entries) {
        const node = this.createNode(child, depth);
        fragment.appendChild(node);
        if (child.kind === "directory") {
          const children = this.createChildrenContainer();
          fragment.appendChild(children);
        }
      }

      wrapper.appendChild(fragment);
      this.loadedDirs.add(entry.path);
    } catch (error) {
      console.error(error);
      notifier.show(`读取目录失败：${(error as Error).message ?? error}`);
    }
  }

  private createNode(entry: FsEntry, depth: number) {
    const node = document.createElement("div");
    node.className = "tree-node";
    node.tabIndex = 0;
    node.dataset.path = entry.path;
    node.dataset.kind = entry.kind;
    node.dataset.expanded = "false";
    node.style.paddingLeft = `${Math.min(depth * 14, 80)}px`;

    const caret = document.createElement("span");
    caret.className = "caret";
    if (entry.kind !== "directory") {
      caret.style.visibility = "hidden";
    }

    const icon = document.createElement("span");
    icon.className = "file-icon";
    icon.textContent = entry.kind === "directory" ? "📁" : resolveFileIcon(entry.name);

    const label = document.createElement("span");
    label.textContent = entry.name;

    node.appendChild(caret);
    node.appendChild(icon);
    node.appendChild(label);

    if (entry.kind === "directory") {
      node.addEventListener("click", async (event) => {
        event.stopPropagation();
        await this.toggleDirectory(node, entry);
      });
      node.addEventListener("keydown", async (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          await this.toggleDirectory(node, entry);
        }
      });
    } else {
      node.addEventListener("click", (event) => {
        event.stopPropagation();
        this.selectNode(node);
        this.onSelect(entry);
      });
      node.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          this.selectNode(node);
          this.onSelect(entry);
        }
      });
    }

    return node;
  }

  private async toggleDirectory(node: HTMLElement, entry: FsEntry) {
    const wrapper = node.nextElementSibling as HTMLElement | null;
    if (!wrapper || !wrapper.classList.contains("tree-children")) {
      return;
    }

    const isExpanded = node.dataset.expanded === "true";
    if (isExpanded) {
      node.dataset.expanded = "false";
      wrapper.classList.add("hidden");
      return;
    }

    node.dataset.expanded = "true";
    wrapper.classList.remove("hidden");

    if (!this.loadedDirs.has(entry.path)) {
      await this.populateDirectory(entry, wrapper, this.getDepth(node) + 1);
    }
  }

  private getDepth(node: HTMLElement) {
    const paddingLeft = node.style.paddingLeft;
    const value = Number.parseInt(paddingLeft.replace("px", ""), 10);
    return Number.isNaN(value) ? 0 : Math.floor(value / 14);
  }

  private selectNode(node: HTMLElement) {
    if (this.selectedNode) {
      this.selectedNode.dataset.selected = "false";
    }
    node.dataset.selected = "true";
    this.selectedNode = node;
  }
}

interface TabRecord extends ViewerState {
  entry: FsEntry;
  element: HTMLDivElement;
  dirty: boolean;
}

class TabManager {
  private tabs = new Map<string, TabRecord>();
  private order: string[] = [];
  private activeId: string | null = null;
  private overflowIds: string[] = [];
  private overflowHost: HTMLElement | null;
  private overflowButton: HTMLButtonElement | null = null;
  private overflowPanel: HTMLDivElement | null = null;
  private overflowList: HTMLDivElement | null = null;
  private overflowVisible = false;
  private layoutQueued = false;
  private resizeObserver: ResizeObserver | null = null;
  private handleDocumentPointerDown = (event: PointerEvent) => {
    if (!this.overflowVisible) {
      return;
    }
    const target = event.target as Node;
    if (
      this.overflowPanel &&
      !this.overflowPanel.contains(target) &&
      this.overflowButton &&
      !this.overflowButton.contains(target)
    ) {
      this.hideOverflowMenu();
    }
  };
  private handleDocumentKeyDown = (event: KeyboardEvent) => {
    if (!this.overflowVisible) {
      return;
    }
    if (event.key === "Escape") {
      this.hideOverflowMenu();
    }
  };
  private handleWindowBlur = () => {
    if (this.overflowVisible) {
      this.hideOverflowMenu();
    }
  };
  private handleWindowResize = () => {
    this.scheduleLayout();
  };

  constructor(
    private container: HTMLElement,
    private onSelect: (tab: TabRecord) => void,
    private onEmpty: () => void,
    private onContextMenu?: (tab: TabRecord, event: MouseEvent) => void,
    overflowHost?: HTMLElement | null,
  ) {
    this.overflowHost = overflowHost ?? null;
    this.setupOverflowControls();
  }

  upsert(entry: FsEntry, state: ViewerState) {
    const id = entry.path;
    let record = this.tabs.get(id);

    if (record) {
      record.content = state.content;
      record.mode = state.mode;
      record.svgState = state.svgState;
    } else {
      const tab = document.createElement("div");
      tab.className = "editor-tab";
      tab.setAttribute("role", "tab");
      tab.dataset.path = id;
      tab.innerHTML = `<span class="tab-label">${entry.name}</span><button class="tab-close" type="button" aria-label="关闭标签">×</button>`;
      this.container.appendChild(tab);

      const newRecord: TabRecord = {
        entry,
        element: tab,
        content: state.content,
        mode: state.mode,
        dirty: false,
        svgState: state.svgState,
      };
      record = newRecord;
      this.tabs.set(id, newRecord);
      this.order.push(id);

      tab.addEventListener("click", (event) => {
        const target = event.target as HTMLElement;
        if (target.classList.contains("tab-close")) {
          return;
        }
        this.activate(id);
      });

      if (this.onContextMenu) {
        tab.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.onContextMenu?.(newRecord, event);
        });
      }

      const closeBtn = tab.querySelector(".tab-close") as HTMLButtonElement;
      closeBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        this.close(id);
      });
    }

    this.applyDirtyClass(record);
    this.activate(id);
    return record;
  }

  activate(id: string) {
    const record = this.tabs.get(id);
    if (!record) {
      return;
    }

    if (this.activeId && this.activeId !== id) {
      const previous = this.tabs.get(this.activeId);
      if (previous) {
        previous.element.classList.remove("active");
        previous.element.setAttribute("aria-selected", "false");
        previous.element.tabIndex = -1;
      }
    }

    this.activeId = id;
    record.element.classList.add("active");
    record.element.setAttribute("aria-selected", "true");
    record.element.tabIndex = 0;
    record.element.scrollIntoView({ block: "nearest", inline: "nearest" });
    this.onSelect(record);
    this.updateOverflowMenuContent();
    this.scheduleLayout();
  }

  close(id: string) {
    const record = this.tabs.get(id);
    if (!record) {
      return;
    }

    if (record.dirty) {
      const confirmed = window.confirm(`文件 “${record.entry.name}” 尚未保存，确定要关闭吗？`);
      if (!confirmed) {
        return;
      }
    }

    const closedIndex = this.order.indexOf(id);
    record.element.remove();
    this.tabs.delete(id);
    this.order = this.order.filter((item) => item !== id);

    const wasActive = this.activeId === id;
    if (wasActive) {
      this.activeId = null;
    }

    if (this.order.length === 0) {
      this.onEmpty();
      this.scheduleLayout();
      return;
    }

    if (wasActive) {
      const nextIndex = Math.min(Math.max(closedIndex, 0), this.order.length - 1);
      const nextId = this.order[nextIndex];
      this.activate(nextId);
    }

    this.scheduleLayout();
    this.updateOverflowMenuContent();
  }

  get(id: string) {
    return this.tabs.get(id) ?? null;
  }

  getActive() {
    if (!this.activeId) {
      return null;
    }
    return this.tabs.get(this.activeId) ?? null;
  }

  update(id: string, state: ViewerState) {
    const record = this.tabs.get(id);
    if (!record) {
      return;
    }
    record.content = state.content;
    record.mode = state.mode;
    record.svgState = state.svgState;
    this.applyDirtyClass(record);
  }

  reset() {
    this.tabs.clear();
    this.order = [];
    this.activeId = null;
    this.container.innerHTML = "";
    this.onEmpty();
    this.overflowIds = [];
    this.hideOverflowMenu();
    this.updateOverflowControls();
  }

  markDirty(id: string, dirty: boolean) {
    const record = this.tabs.get(id);
    if (!record) {
      return;
    }
    record.dirty = dirty;
    this.applyDirtyClass(record);
  }

  isDirty(id: string) {
    return this.tabs.get(id)?.dirty ?? false;
  }

  hasDirtyTabs() {
    for (const record of this.tabs.values()) {
      if (record.dirty) {
        return true;
      }
    }
    return false;
  }

  getDirtyEntries() {
    return this.order
      .map((id) => this.tabs.get(id))
      .filter((record): record is TabRecord => Boolean(record && record.dirty))
      .map((record) => record.entry);
  }

  private applyDirtyClass(record: TabRecord) {
    record.element.dataset.dirty = record.dirty ? "true" : "false";
    this.updateOverflowMenuContent();
  }

  private setupOverflowControls() {
    if (!this.overflowHost) {
      this.resizeObserver = new ResizeObserver(() => {
        this.scheduleLayout();
      });
      this.resizeObserver.observe(this.container);
      return;
    }

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "tab-overflow-toggle";
    toggle.id = "tab-overflow-toggle";
    toggle.title = "更多标签";
    toggle.setAttribute("aria-haspopup", "true");
    toggle.setAttribute("aria-expanded", "false");
    toggle.hidden = true;
    toggle.textContent = "▾";

    const referenceNode = this.overflowHost.firstChild ?? null;
    this.overflowHost.insertBefore(toggle, referenceNode);

    const panel = document.createElement("div");
    panel.className = "tab-overflow-panel";
    panel.hidden = true;
    panel.dataset.visible = "false";
    panel.setAttribute("role", "menu");

    const list = document.createElement("div");
    list.className = "tab-overflow-list";
    panel.appendChild(list);

    document.body.appendChild(panel);

    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      if (this.overflowIds.length === 0) {
        return;
      }
      if (this.overflowVisible) {
        this.hideOverflowMenu();
      } else {
        this.showOverflowMenu();
      }
    });

    this.overflowButton = toggle;
    this.overflowPanel = panel;
    this.overflowList = list;

    document.addEventListener("pointerdown", this.handleDocumentPointerDown);
    document.addEventListener("keydown", this.handleDocumentKeyDown);
    window.addEventListener("blur", this.handleWindowBlur);
    window.addEventListener("resize", this.handleWindowResize);

    this.resizeObserver = new ResizeObserver(() => {
      this.scheduleLayout();
    });
    this.resizeObserver.observe(this.container);
  }

  private scheduleLayout() {
    if (this.layoutQueued) {
      return;
    }
    this.layoutQueued = true;
    window.requestAnimationFrame(() => {
      this.layoutQueued = false;
      this.relayout();
    });
  }

  private prepareTabsForMeasurement() {
    for (const id of this.order) {
      const record = this.tabs.get(id);
      if (!record) {
        continue;
      }
      record.element.dataset.overflow = "false";
      record.element.hidden = false;
      record.element.style.display = "";
      record.element.setAttribute("aria-hidden", "false");
    }
  }

  private relayout() {
    if (!this.container.isConnected) {
      return;
    }

    if (this.tabs.size === 0) {
      this.overflowIds = [];
      this.container.dataset.hasOverflow = "false";
      this.updateOverflowControls();
      return;
    }

    this.prepareTabsForMeasurement();

    const containerRect = this.container.getBoundingClientRect();
    if (containerRect.width <= 0) {
      return;
    }

    const visible: string[] = [];
    const overflow: string[] = [];

    for (const id of this.order) {
      const record = this.tabs.get(id);
      if (!record) {
        continue;
      }
      const rect = record.element.getBoundingClientRect();
      const fits = rect.left >= containerRect.left - 0.5 && rect.right <= containerRect.right + 0.5;
      if (fits) {
        visible.push(id);
      } else {
        overflow.push(id);
      }
    }

    if (this.activeId) {
      const activeOverflowIndex = overflow.indexOf(this.activeId);
      if (activeOverflowIndex !== -1) {
        const replacement = visible.pop();
        if (replacement) {
          overflow[activeOverflowIndex] = replacement;
          visible.push(this.activeId);
        } else {
          overflow.splice(activeOverflowIndex, 1);
          visible.push(this.activeId);
        }
      }
    }

    const overflowSet = new Set(overflow);
    for (const id of this.order) {
      const record = this.tabs.get(id);
      if (!record) {
        continue;
      }
      const inOverflow = overflowSet.has(id);
      if (inOverflow) {
        record.element.dataset.overflow = "true";
        record.element.hidden = true;
        record.element.style.display = "none";
        record.element.setAttribute("aria-hidden", "true");
      } else {
        record.element.dataset.overflow = "false";
        record.element.hidden = false;
        record.element.style.display = "";
        record.element.setAttribute("aria-hidden", "false");
      }
    }

    this.overflowIds = overflow;
    this.container.dataset.hasOverflow = overflow.length > 0 ? "true" : "false";
    this.updateOverflowControls();
  }

  private updateOverflowControls() {
    if (!this.overflowButton || !this.overflowPanel) {
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
        this.resizeObserver.observe(this.container);
      }
      return;
    }

    const hasOverflow = this.overflowIds.length > 0;
    this.overflowButton.hidden = !hasOverflow;
    this.overflowButton.setAttribute("aria-hidden", hasOverflow ? "false" : "true");
    this.overflowButton.dataset.active = this.overflowVisible ? "true" : "false";
    this.overflowButton.dataset.hasActive = this.overflowIds.includes(this.activeId ?? "") ? "true" : "false";
    this.overflowButton.dataset.count = hasOverflow ? String(this.overflowIds.length) : "0";

    if (!hasOverflow) {
      this.hideOverflowMenu();
      this.overflowButton.setAttribute("aria-expanded", "false");
    } else {
      this.overflowButton.disabled = false;
      this.overflowButton.setAttribute("aria-expanded", this.overflowVisible ? "true" : "false");
    }

    this.updateOverflowMenuContent();

    if (!hasOverflow && this.overflowVisible) {
      this.hideOverflowMenu();
    }
  }

  private updateOverflowMenuContent() {
    if (!this.overflowList) {
      return;
    }

    this.overflowList.innerHTML = "";

    if (this.overflowIds.length === 0) {
      return;
    }

    for (const id of this.overflowIds) {
      const record = this.tabs.get(id);
      if (!record) {
        continue;
      }

      const item = document.createElement("div");
      item.className = "tab-overflow-item";
      item.dataset.path = id;
      item.dataset.active = this.activeId === id ? "true" : "false";
      item.dataset.dirty = record.dirty ? "true" : "false";

      const entryButton = document.createElement("button");
      entryButton.type = "button";
      entryButton.className = "tab-overflow-entry";
      entryButton.addEventListener("click", () => {
        this.activate(id);
        this.hideOverflowMenu();
      });

      const badge = document.createElement("span");
      badge.className = "tab-overflow-badge";
      badge.textContent = this.getOverflowBadge(record);

      const label = document.createElement("span");
      label.className = "tab-overflow-label";
      label.textContent = record.entry.name;

      entryButton.append(badge, label);

      const closeButton = document.createElement("button");
      closeButton.type = "button";
      closeButton.className = "tab-overflow-close";
      closeButton.setAttribute("aria-label", `关闭 ${record.entry.name}`);
      closeButton.textContent = "×";
      closeButton.addEventListener("click", (event) => {
        event.stopPropagation();
        this.close(id);
      });

      item.append(entryButton, closeButton);
      this.overflowList.appendChild(item);
    }

    if (this.overflowVisible) {
      this.positionOverflowMenu();
    }
  }

  private getOverflowBadge(tab: TabRecord) {
    const name = tab.entry.name;
    const dotIndex = name.lastIndexOf(".");
    if (dotIndex > 0 && dotIndex < name.length - 1) {
      return name.slice(dotIndex + 1, dotIndex + 4).toUpperCase();
    }
    return name.slice(0, 3).toUpperCase();
  }

  private showOverflowMenu() {
    if (!this.overflowButton || !this.overflowPanel || this.overflowIds.length === 0) {
      return;
    }
    this.updateOverflowMenuContent();
    this.overflowPanel.hidden = false;
    this.overflowPanel.dataset.visible = "true";
    this.overflowPanel.style.visibility = "hidden";
    this.positionOverflowMenu();
    this.overflowPanel.style.visibility = "visible";
    this.overflowVisible = true;
    this.overflowButton.dataset.active = "true";
    this.overflowButton.setAttribute("aria-expanded", "true");
  }

  private hideOverflowMenu() {
    if (!this.overflowPanel || !this.overflowButton) {
      return;
    }
    if (!this.overflowVisible) {
      this.overflowPanel.hidden = true;
      this.overflowPanel.dataset.visible = "false";
      return;
    }
    this.overflowPanel.hidden = true;
    this.overflowPanel.dataset.visible = "false";
    this.overflowVisible = false;
    this.overflowButton.dataset.active = "false";
    this.overflowButton.setAttribute("aria-expanded", "false");
  }

  private positionOverflowMenu() {
    if (!this.overflowPanel || !this.overflowButton) {
      return;
    }

    const margin = 8;
    const rect = this.overflowButton.getBoundingClientRect();
    const panelRect = this.overflowPanel.getBoundingClientRect();

    let left = rect.left;
    let top = rect.bottom + margin;

    if (left + panelRect.width + margin > window.innerWidth) {
      left = Math.max(margin, window.innerWidth - panelRect.width - margin);
    }

    if (top + panelRect.height + margin > window.innerHeight) {
      top = Math.max(margin, window.innerHeight - panelRect.height - margin);
    }

    this.overflowPanel.style.left = `${left}px`;
    this.overflowPanel.style.top = `${top}px`;
  }
}

interface TabContextMenuItemElements {
  button: HTMLButtonElement;
  detail: HTMLElement;
}

class TabContextMenu {
  private element: HTMLDivElement;
  private visible = false;
  private currentTab: TabRecord | null = null;
  private items: {
    absolute: TabContextMenuItemElements;
    fileName: TabContextMenuItemElements;
    relative: TabContextMenuItemElements;
  };

  constructor() {
    this.element = document.createElement("div");
    this.element.className = "tab-context-menu";
    this.element.setAttribute("role", "menu");
    this.element.dataset.visible = "false";
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="tab-context-group">
        <div class="tab-context-title">复制</div>
        <button type="button" class="tab-context-item" data-action="absolute">
          <span class="tab-context-primary">绝对路径</span>
          <span class="tab-context-secondary" data-detail="absolute"></span>
        </button>
        <button type="button" class="tab-context-item" data-action="file">
          <span class="tab-context-primary">文件名</span>
          <span class="tab-context-secondary" data-detail="file"></span>
        </button>
        <button type="button" class="tab-context-item" data-action="relative">
          <span class="tab-context-primary">工作区相对路径</span>
          <span class="tab-context-secondary" data-detail="relative"></span>
        </button>
      </div>
    `;
    document.body.appendChild(this.element);

    this.items = {
      absolute: this.resolveItem("absolute"),
      fileName: this.resolveItem("file"),
      relative: this.resolveItem("relative"),
    };

    this.bindEvents();
  }

  open(tab: TabRecord, event: MouseEvent) {
    this.currentTab = tab;
    this.updateContent(tab);
    this.element.style.visibility = "hidden";
    this.element.hidden = false;
    this.position(event.clientX, event.clientY);
    this.setVisible(true);
  }

  hide() {
    if (!this.visible) {
      return;
    }
    this.setVisible(false);
    this.currentTab = null;
  }

  private resolveItem(action: "absolute" | "file" | "relative"): TabContextMenuItemElements {
    const button = this.element.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
    const detailName = action === "file" ? "file" : action;
    const detail = this.element.querySelector<HTMLElement>(`[data-detail="${detailName}"]`);
    if (!button || !detail) {
      throw new Error("未能初始化标签页右键菜单");
    }
    return { button, detail };
  }

  private bindEvents() {
    this.element.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
    });
    this.element.addEventListener("contextmenu", (event) => {
      event.preventDefault();
    });

    this.items.absolute.button.addEventListener("click", () => {
      const value = this.currentTab?.entry.path ?? null;
      void this.copyValue(value, "已复制绝对路径");
    });

    this.items.fileName.button.addEventListener("click", () => {
      const value = this.currentTab?.entry.name ?? null;
      void this.copyValue(value, "已复制文件名");
    });

    this.items.relative.button.addEventListener("click", () => {
      const value = this.currentTab ? getRelativePathFromWorkspace(this.currentTab.entry.path) : null;
      void this.copyValue(value, "已复制工作区相对路径");
    });

    document.addEventListener("pointerdown", (event) => {
      if (!this.visible) {
        return;
      }
      if (!this.element.contains(event.target as Node)) {
        this.hide();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (!this.visible) {
        return;
      }
      if (event.key === "Escape") {
        this.hide();
      }
    });

    window.addEventListener("blur", () => this.hide());
    window.addEventListener("resize", () => this.hide());
    window.addEventListener("scroll", () => this.hide(), true);
  }

  private setVisible(visible: boolean) {
    this.visible = visible;
    this.element.dataset.visible = visible ? "true" : "false";
    this.element.hidden = !visible;
    this.element.style.visibility = visible ? "visible" : "hidden";
    this.element.setAttribute("aria-hidden", visible ? "false" : "true");
  }

  private position(x: number, y: number) {
    const margin = 8;
    const { innerWidth, innerHeight } = window;
    this.element.style.left = `${x}px`;
    this.element.style.top = `${y}px`;
    const rect = this.element.getBoundingClientRect();
    let posX = x;
    let posY = y;

    if (posX + rect.width + margin > innerWidth) {
      posX = Math.max(margin, innerWidth - rect.width - margin);
    }

    if (posY + rect.height + margin > innerHeight) {
      posY = Math.max(margin, innerHeight - rect.height - margin);
    }

    this.element.style.left = `${posX}px`;
    this.element.style.top = `${posY}px`;
  }

  private updateContent(tab: TabRecord) {
    this.items.absolute.detail.textContent = tab.entry.path;
    this.items.fileName.detail.textContent = tab.entry.name;

    const relative = getRelativePathFromWorkspace(tab.entry.path);
    if (relative === null) {
      this.items.relative.detail.textContent = "未选择工作区";
      this.items.relative.button.disabled = true;
    } else {
      this.items.relative.detail.textContent = relative;
      this.items.relative.button.disabled = false;
    }
  }

  private async copyValue(value: string | null, successMessage: string) {
    if (!value) {
      notifier.show("没有可复制的内容");
      this.hide();
      return;
    }
    try {
      await writeClipboardText(value);
      notifier.show(successMessage);
    } catch (error) {
      console.error("复制到剪贴板失败", error);
      notifier.show("复制失败，请重试");
    }
    this.hide();
  }
}

function isMarkdown(fileName: string) {
  return /\.(md|markdown|mdown|mkd|mkdn)$/i.test(fileName);
}

function isSvg(fileName: string) {
  return /\.svg$/i.test(fileName);
}

function resolveFileIcon(name: string) {
  if (isMarkdown(name)) return "📝";
  if (isSvg(name)) return "🖼";
  return "📄";
}

function extractName(fullPath: string) {
  const segments = fullPath.split(/\\|\//);
  return segments[segments.length - 1] || fullPath;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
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

class MermaidRenderer {
  private loadPromise: Promise<any> | null = null;
  private idSeed = 0;
  private loadFailed = false;

  constructor(private notify: Notification) {}

  async render(container: HTMLElement) {
    const blocks = Array.from(container.querySelectorAll<HTMLElement>("pre[data-mermaid]"));
    if (blocks.length === 0) {
      return;
    }

    const wrappers = blocks.map((block) => this.prepareWrapper(block));
    const renderable = wrappers.filter((wrapper) => (wrapper.dataset.source ?? "").trim().length > 0);
    if (renderable.length === 0) {
      return;
    }

    let mermaidApi: any;
    try {
      mermaidApi = await this.ensureMermaid();
    } catch (error) {
      console.error("Mermaid 库加载失败", error);
      this.showLoadErrorOnce();
      for (const wrapper of renderable) {
        this.showError(wrapper, "Mermaid 库加载失败", () => {
          void this.retryWrapper(wrapper);
        });
      }
      return;
    }

    for (const wrapper of renderable) {
      await this.renderWithApi(wrapper, mermaidApi);
    }
  }

  private async ensureMermaid(): Promise<any> {
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        const module = await import(/* @vite-ignore */ "https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs");
        const api = module.default ?? module;
        if (api && typeof api.initialize === "function") {
          api.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: "dark",
          });
        }
        return api;
      })();
    }
    try {
      return await this.loadPromise;
    } catch (error) {
      this.loadPromise = null;
      throw error;
    }
  }

  private showLoadErrorOnce() {
    if (this.loadFailed) {
      return;
    }
    this.loadFailed = true;
    this.notify.show("Mermaid 加载失败，请检查网络连接");
  }

  private prepareWrapper(block: HTMLElement) {
    const wrapper = document.createElement("div");
    wrapper.className = "mermaid-wrapper";
    const source = block.textContent?.trim() ?? "";
    if (source) {
      wrapper.dataset.source = source;
    }
    block.replaceWith(wrapper);

    if (!source) {
      this.showError(wrapper, "Mermaid 内容为空");
    }

    return wrapper;
  }

  private async renderWithApi(wrapper: HTMLElement, api: any) {
    const source = wrapper.dataset.source ?? "";
    if (!source) {
      return;
    }

    wrapper.innerHTML = "";
    wrapper.classList.add("mermaid-rendering");
    try {
      const id = `mermaid-${Date.now()}-${this.idSeed++}`;
      const { svg } = await api.render(id, source);
      wrapper.classList.remove("mermaid-rendering");
      const image = this.createImageNode(svg);
      wrapper.appendChild(image);
    } catch (error) {
      wrapper.classList.remove("mermaid-rendering");
      console.error("Mermaid 渲染失败", error);
      this.showError(wrapper, "Mermaid 渲染失败", () => {
        void this.retryWrapper(wrapper);
      });
      this.notify.show("Mermaid 渲染失败，请检查语法");
    }
  }

  private async retryWrapper(wrapper: HTMLElement) {
    wrapper.innerHTML = "";
    wrapper.classList.remove("mermaid-rendering");
    wrapper.classList.remove("mermaid-error-state");
    wrapper.classList.add("mermaid-rendering");
    let mermaidApi: any;
    try {
      mermaidApi = await this.ensureMermaid();
    } catch (error) {
      console.error("Mermaid 库加载失败", error);
      this.showLoadErrorOnce();
      this.showError(wrapper, "Mermaid 库加载失败", () => {
        void this.retryWrapper(wrapper);
      });
      return;
    }
    await this.renderWithApi(wrapper, mermaidApi);
  }

  private showError(wrapper: HTMLElement, message: string, retry?: () => void) {
    wrapper.classList.remove("mermaid-rendering");
    wrapper.classList.add("mermaid-error-state");
    wrapper.innerHTML = "";

    const container = document.createElement("div");
    container.className = "mermaid-error";

    const text = document.createElement("p");
    text.textContent = message;
    container.appendChild(text);

    if (retry) {
      const actions = document.createElement("div");
      actions.className = "mermaid-error-actions";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mermaid-retry-btn";
      button.textContent = "重试渲染";
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        void retry();
      });
      actions.appendChild(button);
      container.appendChild(actions);
    }

    wrapper.appendChild(container);
  }

  private createImageNode(svg: string) {
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const img = document.createElement("img");
    img.className = "mermaid-diagram";
    img.alt = "Mermaid 图表";
    img.src = url;
    img.addEventListener(
      "load",
      () => {
        URL.revokeObjectURL(url);
      },
      { once: true },
    );
    return img;
  }
}

const notifier = new Notification();

historyStore = new HistoryStore(notifier);
startupScreenManager = new StartupScreen(
  startupScreenEl,
  startupHistoryList,
  startupHistoryEmpty,
  startupOpenButton,
  notifier,
  historyStore,
);
startupScreenManager.setOpenFolderFlow(selectAndOpenFolder);
startupScreenManager.setOpenWorkspaceHandler(async (path) => {
  await openWorkspace(path);
});
void startupScreenManager.initialize();

function bindCopyablePath(
  element: HTMLElement | null,
  getValue: () => string | null,
  options: { success: string; empty?: string; fail?: string; hint?: string } = { success: "已复制" },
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
      await writeClipboardText(text);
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

const mermaidRenderer = new MermaidRenderer(notifier);
const statusBar = new StatusBar(statusFileEl, statusInfoEl, statusZoomEl);
statusBar.reset();

const tabContextMenu = new TabContextMenu();

let tabManager: TabManager;

const svgViewport = new SvgViewport(svgContainer, svgCanvas, (scale) => {
  statusBar.setZoom(`${Math.round(scale * 100)}%`);
});

const fileViewer = new FileViewer(
  markdownPane,
  svgPane,
  emptyState,
  svgViewport,
  statusBar,
  currentFileLabel,
  {
    viewerArea,
    editorPane: markdownEditorPane,
    editor: markdownEditor,
    viewerTools,
    modeButtons: markdownModeButtons!,
    saveButton: saveFileButton,
    onDirtyChange: (entry, dirty) => {
      tabManager?.markDirty(entry.path, dirty);
    },
    onStateChange: (entry, state) => {
      tabManager?.update(entry.path, state);
    },
  },
);

tabManager = new TabManager(
  editorTabsContainer,
  (tab) => {
    fileViewer.renderFromCache(tab.entry, tab, { dirty: tab.dirty });
    refreshButton && (refreshButton.disabled = false);
  },
  () => {
    fileViewer.reset();
    refreshButton && (refreshButton.disabled = true);
  },
  (tab, event) => {
    tabContextMenu.open(tab, event);
  },
  editorActions,
);

bindCopyablePath(
  currentFileLabel,
  () => fileViewer.entry?.path ?? null,
  {
    success: "已复制文件路径",
    empty: "暂无可复制的文件路径",
    hint: "点击复制文件路径",
  },
);

bindCopyablePath(
  statusFileEl,
  () => fileViewer.entry?.path ?? null,
  {
    success: "已复制文件路径",
    empty: "尚未打开文件，无法复制路径",
    hint: "点击复制文件路径",
  },
);

const explorer = new Explorer(explorerTree, async (entry) => {
  await openFileEntry(entry);
});

if (openFolderBtn) {
  openFolderBtn.addEventListener("click", () => {
    void selectAndOpenFolder();
  });
}

if (refreshButton) {
  refreshButton.addEventListener("click", async () => {
    if (refreshButton.disabled) return;
    const active = tabManager.getActive();
    if (!active) return;
    if (tabManager.isDirty(active.entry.path)) {
      const confirmed = window.confirm(
        `文件 “${active.entry.name}” 存在未保存的更改。重新加载将放弃这些更改，确定继续吗？`,
      );
      if (!confirmed) {
        return;
      }
    }
    const state = await fileViewer.reload();
    if (state) {
      tabManager.update(active.entry.path, state);
    }
  });
}

document.addEventListener("keydown", async (event) => {
  if (event.defaultPrevented) {
    return;
  }
  const isSaveKey = (event.key === "s" || event.key === "S") && (event.metaKey || event.ctrlKey);
  if (!isSaveKey) {
    return;
  }
  event.preventDefault();
  await fileViewer.save();
});

window.addEventListener("beforeunload", (event) => {
  if (tabManager.hasDirtyTabs()) {
    event.preventDefault();
    event.returnValue = "";
  }
});

window.addEventListener("dragover", (event) => {
  event.preventDefault();
});

window.addEventListener("drop", (event) => {
  event.preventDefault();
});

async function selectAndOpenFolder() {
  if (selectingFolder) {
    return;
  }
  selectingFolder = true;
  try {
    const chosenPath = await pickFolder();
    if (!chosenPath) {
      return;
    }
    await openWorkspace(chosenPath);
  } catch (error) {
    console.error("选择文件夹时出错", error);
    notifier.show("打开文件夹失败，请重试");
  } finally {
    selectingFolder = false;
  }
}

async function pickFolder() {
  try {
    const result = await invokeWithRetry<string | null>("pick_folder", {}, 3);
    return result ?? null;
  } catch (error) {
    console.error(error);
    notifier.show(`打开文件夹失败：${(error as Error).message ?? error}`);
    return null;
  }
}

async function invokeWithRetry<T>(command: string, args: Record<string, unknown>, retries = 1) {
  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      return await invoke<T>(command, args);
    } catch (error) {
      attempt += 1;
      const message = String((error as Error)?.message ?? error ?? "");
      const transient = /not\s+ready/i.test(message) || /initializing/i.test(message);
      if (!transient || attempt > retries) {
        throw error;
      }
      await delay(150 * attempt);
    }
  }
}

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function openWorkspace(path: string, options: { notify?: boolean } = {}) {
  const { notify = true } = options;
  const previousRoot = workspaceRootPath;
  try {
    if (tabManager.hasDirtyTabs()) {
      const dirtyEntries = tabManager.getDirtyEntries();
      const names = dirtyEntries.map((entry) => entry.name).join("、");
      const warning = names.length > 0 ? `（${names}）` : "";
      const confirmed = window.confirm(
        `当前仍有未保存的更改${warning}。切换工作区会丢失这些修改，是否继续？`,
      );
      if (!confirmed) {
        return;
      }
    }
    tabManager.reset();
    workspaceRootPath = null;
    await explorer.loadRoot(path);
    workspaceRootPath = path;
    currentFolderLabel && (currentFolderLabel.textContent = path);
    statusBar.setInfo(`Workspace • ${extractName(path)}`);
    try {
      await historyStore.record(path, extractName(path));
    } catch (error) {
      console.error("记录历史记录失败", error);
    }
    await startupScreenManager.handleWorkspaceOpened();
    if (notify) {
      notifier.show(`已打开文件夹：${path}`);
    }
  } catch (error) {
    workspaceRootPath = previousRoot;
    console.error(error);
    notifier.show(`打开文件夹失败：${(error as Error).message ?? error}`);
  }
}

async function openFileEntry(entry: FsEntry) {
  const existing = tabManager.get(entry.path);
  if (existing) {
    tabManager.activate(entry.path);
    return;
  }

  const state = await fileViewer.open(entry);
  if (!state) {
    return;
  }

  tabManager.upsert(entry, state);
  refreshButton && (refreshButton.disabled = false);
}

async function getPathInfo(path: string) {
  try {
    return await invoke<FsEntry>("path_info", { path });
  } catch (error) {
    console.error(error);
    return null;
  }
}

function getParentDirectory(path: string) {
  const sanitized = path.replace(/[\\/]+$/, "");
  const separatorIndex = Math.max(sanitized.lastIndexOf("/"), sanitized.lastIndexOf("\\"));
  if (separatorIndex < 0) {
    return null;
  }
  let parent = sanitized.slice(0, separatorIndex);
  if (parent.length === 0) {
    return sanitized.startsWith("/") ? "/" : null;
  }
  if (/^[a-zA-Z]:$/.test(parent)) {
    parent += "\\";
  }
  return parent;
}

function normalizePathSeparators(path: string) {
  return path.replace(/\\/g, "/");
}

function sanitizeWorkspaceRoot(path: string) {
  const normalized = normalizePathSeparators(path);
  if (normalized === "/") {
    return normalized;
  }
  if (/^[a-zA-Z]:\/?$/.test(normalized)) {
    return normalized.endsWith("/") ? normalized : `${normalized}/`;
  }
  return normalized.replace(/\/+$/, "");
}

function getRelativePathFromWorkspace(path: string) {
  if (!workspaceRootPath) {
    return null;
  }
  const sanitizedRoot = sanitizeWorkspaceRoot(workspaceRootPath);
  const sanitizedPath = normalizePathSeparators(path);
  const rootCompare = normalizePathForComparison(sanitizedRoot);
  const pathCompare = normalizePathForComparison(sanitizedPath);
  if (pathCompare === rootCompare) {
    return extractName(path);
  }
  const rootWithSlash = sanitizedRoot.endsWith("/") ? sanitizedRoot : `${sanitizedRoot}/`;
  const rootWithSlashCompare = normalizePathForComparison(rootWithSlash);
  if (!pathCompare.startsWith(rootWithSlashCompare)) {
    return extractName(path);
  }
  const relative = sanitizedPath.slice(rootWithSlash.length);
  return relative.length > 0 ? relative : extractName(path);
}

async function writeClipboardText(value: string) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    await navigator.clipboard.writeText(value);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.top = "-1000px";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);

  const selection = document.getSelection();
  const originalRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

  textarea.select();
  textarea.setSelectionRange(0, value.length);

  const success = document.execCommand("copy");

  if (selection) {
    selection.removeAllRanges();
    if (originalRange) {
      selection.addRange(originalRange);
    }
  }

  document.body.removeChild(textarea);

  if (!success) {
    throw new Error("execCommand copy failed");
  }
}

function normalizePathForComparison(path: string) {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

async function handleDroppedPaths(paths: string[]) {
  if (paths.length === 0) {
    return;
  }

  const inspected = await Promise.all(
    paths.map(async (rawPath) => {
      const info = await getPathInfo(rawPath);
      return info ? { info, rawPath } : null;
    }),
  );

  const validEntries = inspected.filter((item): item is { info: FsEntry; rawPath: string } => item !== null);
  if (validEntries.length === 0) {
    notifier.show("拖放的项目不受支持");
    return;
  }

  const directoryEntry = validEntries.find((item) => item.info.kind === "directory");
  if (directoryEntry) {
    await openWorkspace(directoryEntry.info.path);
    return;
  }

  const files = validEntries.filter((item) => item.info.kind === "file").map((item) => item.info);
  if (files.length === 0) {
    notifier.show("拖放的项目不受支持");
    return;
  }

  const parentPath = getParentDirectory(files[0].path);
  if (!parentPath) {
    notifier.show("无法确定文件所在的文件夹");
    return;
  }

  await openWorkspace(parentPath, { notify: false });

  const normalizedParent = normalizePathForComparison(parentPath);
  let openedCount = 0;

  for (const fileEntry of files) {
    const fileParent = getParentDirectory(fileEntry.path);
    if (!fileParent) {
      continue;
    }
    if (normalizePathForComparison(fileParent) !== normalizedParent) {
      continue;
    }
    await openFileEntry(fileEntry);
    openedCount += 1;
  }

  if (openedCount === 0) {
    notifier.show("未能打开拖放的文件");
  } else if (openedCount === 1) {
    notifier.show(`已打开文件：${files[0].name}`);
  } else {
    notifier.show(`已打开 ${openedCount} 个文件`);
  }
}

class NativeFileDrop {
  private unlisteners: Array<() => void> = [];

  constructor(
    private overlay: HTMLElement,
    private onPaths: (paths: string[]) => Promise<void>,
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
      case "over": {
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
          notifier.show("未能识别拖放的文件路径");
          return;
        }
        try {
          await this.onPaths(paths);
        } catch (error) {
          console.error(error);
          notifier.show("处理拖放的文件时出现错误");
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

new NativeFileDrop(dropOverlay, handleDroppedPaths);
