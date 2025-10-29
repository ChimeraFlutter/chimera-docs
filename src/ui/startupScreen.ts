import { invoke } from "@tauri-apps/api/core";
import type { FsEntry } from "../core/types";
import type { HistoryStore, HistoryRecord } from "../core/services/historyStore";
import type { Notification } from "./notification";
import { showConfirmDialog } from "./inputDialog";

export interface HistoryItem extends HistoryRecord {
  missing?: boolean;
}

export class StartupScreen {
  private openFolderFlow: (() => Promise<void>) | null = null;
  private openWorkspaceHandler: ((path: string) => Promise<void>) | null = null;
  private visible: boolean;
  private opening = false;

  constructor(
    private element: HTMLElement,
    private historyList: HTMLElement,
    private historyEmpty: HTMLElement,
    private openButton: HTMLButtonElement,
    private notifier: Notification,
    private historyStore: HistoryStore,
  ) {
    this.visible = !this.element.classList.contains("startup-screen-hidden");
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
      .filter((entry) => this.isValidRecord(entry))
      .map((entry) => this.historyStore.normalizeEntry(entry));

    const checks = await Promise.all(
      validEntries.map(async (entry) => {
        const exists = await this.checkDirectory(entry.path);
        return { ...entry, missing: !exists } as HistoryItem;
      }),
    );
    this.renderHistory(checks);
  }

  async handleWorkspaceOpened() {
    this.setOpening(false);
    this.hide();
    await this.refreshHistory();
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

  private async handleHistoryOpen(entry: HistoryItem) {
    if (!this.openWorkspaceHandler) {
      return;
    }
    const exists = await this.checkDirectory(entry.path);
    if (!exists) {
      this.notifier.show("文件夹不存在");
      const shouldRemove = await showConfirmDialog("文件夹不存在，是否从历史记录中移除？");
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

  private async handleHistoryRemove(path: string) {
    const removed = await this.historyStore.remove(path);
    if (removed) {
      this.notifier.show("已移除历史记录");
      await this.refreshHistory();
    }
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

  private isValidRecord(record: unknown): record is HistoryRecord {
    if (!record || typeof record !== "object") {
      return false;
    }
    const candidate = record as Partial<HistoryRecord>;
    return typeof candidate.path === "string" && candidate.path.trim().length > 0;
  }
}
