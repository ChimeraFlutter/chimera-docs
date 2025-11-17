import type { FsEntry } from "../../core/types";
import { initCopyPathHandlers, updateCopyPathItems } from "../context/copyPathMenu";
import type { CopyPathItems } from "../context/copyPathMenu";
import type { TabRecord } from "./types";
import type { TabManager } from "./TabManager";

export class TabContextMenu {
  private element: HTMLDivElement;
  private visible = false;
  private currentTab: TabRecord | null = null;
  private items: CopyPathItems;

  constructor(
    private notify: (message: string) => void,
    private copyToClipboard: (value: string) => Promise<void>,
    private getRelativePath: (path: string) => string | null,
    private tabManager: TabManager,
  ) {
    this.element = document.createElement("div");
    this.element.className = "tab-context-menu";
    this.element.setAttribute("role", "menu");
    this.element.dataset.visible = "false";
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="tab-context-group">
        <div class="tab-context-title">标签操作</div>
        <button type="button" class="tab-context-item" data-action="close-others">
          <span class="tab-context-primary">关闭其他标签</span>
        </button>
        <button type="button" class="tab-context-item" data-action="close-to-right">
          <span class="tab-context-primary">关闭右侧标签</span>
        </button>
        <button type="button" class="tab-context-item" data-action="close-to-left">
          <span class="tab-context-primary">关闭左侧标签</span>
        </button>
        <button type="button" class="tab-context-item" data-action="close-all">
          <span class="tab-context-primary">关闭所有标签</span>
        </button>
      </div>
      <div class="tab-context-divider"></div>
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

    initCopyPathHandlers(
      this.items,
      () => this.currentTab?.entry ?? null,
      {
        notify: this.notify,
        copyToClipboard: this.copyToClipboard,
        resolveRelativePath: (path: string) => this.getRelativePath(path),
      },
      () => this.hide(),
    );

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

  private resolveItem(action: "absolute" | "file" | "relative"): { button: HTMLButtonElement; detail: HTMLElement } {
    const button = this.element.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
    const detailName = action === "file" ? "file" : action;
    const detail = this.element.querySelector<HTMLElement>(`[data-detail="${detailName}"]`);
    if (!button || !detail) {
      throw new Error("未能初始化标签页右键菜单");
    }
    return { button, detail };
  }

  private bindEvents() {
    // Tab action handlers
    const closeOthersBtn = this.element.querySelector<HTMLButtonElement>('[data-action="close-others"]');
    const closeToRightBtn = this.element.querySelector<HTMLButtonElement>('[data-action="close-to-right"]');
    const closeToLeftBtn = this.element.querySelector<HTMLButtonElement>('[data-action="close-to-left"]');
    const closeAllBtn = this.element.querySelector<HTMLButtonElement>('[data-action="close-all"]');

    closeOthersBtn?.addEventListener("click", () => {
      if (this.currentTab) {
        void this.tabManager.closeOtherTabs(this.currentTab.id);
        this.hide();
      }
    });

    closeToRightBtn?.addEventListener("click", () => {
      if (this.currentTab) {
        void this.tabManager.closeTabsToRight(this.currentTab.id);
        this.hide();
      }
    });

    closeToLeftBtn?.addEventListener("click", () => {
      if (this.currentTab) {
        void this.tabManager.closeTabsToLeft(this.currentTab.id);
        this.hide();
      }
    });

    closeAllBtn?.addEventListener("click", () => {
      void this.tabManager.closeAllTabs();
      this.hide();
    });

    // General menu event handlers
    this.element.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
    });
    this.element.addEventListener("contextmenu", (event) => {
      event.preventDefault();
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
    updateCopyPathItems(this.items, tab.entry as FsEntry, (path) => this.getRelativePath(path));
  }
}
