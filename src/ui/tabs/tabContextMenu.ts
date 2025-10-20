import type { TabRecord } from "./types";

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
