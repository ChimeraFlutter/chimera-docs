import type { FsEntry, ViewerState } from "../core/types";

export interface TabRecord extends ViewerState {
  entry: FsEntry;
  element: HTMLDivElement;
  dirty: boolean;
}

export class TabManager {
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

export class TabContextMenu {
  private element: HTMLDivElement;
  private visible = false;
  private currentTab: TabRecord | null = null;
  private items: {
    absolute: TabContextMenuItemElements;
    fileName: TabContextMenuItemElements;
    relative: TabContextMenuItemElements;
  };

  constructor(
    private notify: (message: string) => void,
    private copyToClipboard: (value: string) => Promise<void>,
    private getRelativePath: (path: string) => string | null,
  ) {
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

  setRelativePathResolver(resolver: (path: string) => string | null) {
    this.getRelativePath = resolver;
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
      const value = this.currentTab ? this.getRelativePath(this.currentTab.entry.path) : null;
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

    const relative = this.getRelativePath(tab.entry.path);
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
      this.notify("没有可复制的内容");
      this.hide();
      return;
    }
    try {
      await this.copyToClipboard(value);
      this.notify(successMessage);
    } catch (error) {
      console.error("复制到剪贴板失败", error);
      this.notify("复制失败，请重试");
    }
    this.hide();
  }
}
