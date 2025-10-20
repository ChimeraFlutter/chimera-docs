import type { FsEntry } from "../../core/types";
import { initCopyPathHandlers, updateCopyPathItems, type CopyPathItems } from "./copyPathMenu";

export type ExplorerAction =
  | "cut"
  | "copy"
  | "paste"
  | "delete"
  | "rename"
  | "new-file"
  | "new-folder";

export interface ExplorerMenuAvailability {
  canCut: boolean;
  canCopy: boolean;
  canPaste: boolean;
  canDelete: boolean;
  canRename: boolean;
  canCreate: boolean;
  isDirectory: boolean;
}

interface ExplorerContextMenuOptions {
  notify: (message: string) => void;
  copyToClipboard: (value: string) => Promise<void>;
  resolveRelativePath: (path: string) => string | null;
  onAction: (action: ExplorerAction, entry: FsEntry) => void;
}

export class ExplorerContextMenu {
  private element: HTMLDivElement;
  private visible = false;
  private currentEntry: FsEntry | null = null;
  private items: Record<ExplorerAction, HTMLButtonElement>;
  private copyItems: CopyPathItems;
  private newGroup: HTMLElement;
  private availability: ExplorerMenuAvailability | null = null;

  constructor(private options: ExplorerContextMenuOptions) {
    this.element = document.createElement("div");
    this.element.className = "tab-context-menu explorer-context-menu";
    this.element.setAttribute("role", "menu");
    this.element.dataset.visible = "false";
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="tab-context-group" data-group="actions">
        <div class="tab-context-title">操作</div>
        <button type="button" class="tab-context-item" data-action="cut">
          <span class="tab-context-primary">剪切</span>
        </button>
        <button type="button" class="tab-context-item" data-action="copy">
          <span class="tab-context-primary">复制</span>
        </button>
        <button type="button" class="tab-context-item" data-action="paste">
          <span class="tab-context-primary">粘贴</span>
        </button>
      </div>
      <div class="tab-context-group" data-group="manage">
        <div class="tab-context-title">管理</div>
        <button type="button" class="tab-context-item" data-action="rename">
          <span class="tab-context-primary">重命名</span>
        </button>
        <button type="button" class="tab-context-item" data-action="delete">
          <span class="tab-context-primary">删除</span>
        </button>
      </div>
      <div class="tab-context-group" data-group="new">
        <div class="tab-context-title">新建</div>
        <button type="button" class="tab-context-item" data-action="new-file">
          <span class="tab-context-primary">新建文件</span>
        </button>
        <button type="button" class="tab-context-item" data-action="new-folder">
          <span class="tab-context-primary">新建文件夹</span>
        </button>
      </div>
      <div class="tab-context-group" data-group="copy-path">
        <div class="tab-context-title">复制路径</div>
        <button type="button" class="tab-context-item" data-action="copy-path-absolute">
          <span class="tab-context-primary">绝对路径</span>
          <span class="tab-context-secondary" data-detail="absolute"></span>
        </button>
        <button type="button" class="tab-context-item" data-action="copy-path-file">
          <span class="tab-context-primary">文件名</span>
          <span class="tab-context-secondary" data-detail="file"></span>
        </button>
        <button type="button" class="tab-context-item" data-action="copy-path-relative">
          <span class="tab-context-primary">工作区相对路径</span>
          <span class="tab-context-secondary" data-detail="relative"></span>
        </button>
      </div>
    `;
    document.body.appendChild(this.element);

    this.items = {
      cut: this.resolveActionButton("cut"),
      copy: this.resolveActionButton("copy"),
      paste: this.resolveActionButton("paste"),
      delete: this.resolveActionButton("delete"),
      rename: this.resolveActionButton("rename"),
      "new-file": this.resolveActionButton("new-file"),
      "new-folder": this.resolveActionButton("new-folder"),
    };

    this.copyItems = {
      absolute: this.resolveCopyItem("absolute"),
      fileName: this.resolveCopyItem("file"),
      relative: this.resolveCopyItem("relative"),
    };

    initCopyPathHandlers(
      this.copyItems,
      () => this.currentEntry,
      {
        notify: this.options.notify,
        copyToClipboard: this.options.copyToClipboard,
        resolveRelativePath: (path) => this.options.resolveRelativePath(path),
      },
      () => this.hide(),
    );

    this.newGroup = this.element.querySelector('[data-group="new"]') as HTMLElement;

    this.bindEvents();
  }

  open(entry: FsEntry, availability: ExplorerMenuAvailability, event: MouseEvent) {
    this.currentEntry = entry;
    this.availability = availability;
    this.updateCopyItems(entry);
    this.applyAvailability();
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
    this.currentEntry = null;
    this.availability = null;
  }

  syncPasteAvailability(canPaste: boolean) {
    if (!this.availability) {
      return;
    }
    this.items.paste.disabled = !canPaste;
  }

  private resolveActionButton(action: ExplorerAction) {
    const button = this.element.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
    if (!button) {
      throw new Error(`未能初始化资源管理器菜单按钮：${action}`);
    }
    return button;
  }

  private resolveCopyItem(kind: "absolute" | "file" | "relative") {
    const action = kind === "file" ? "file" : kind;
    const button = this.element.querySelector<HTMLButtonElement>(`[data-action="copy-path-${action}"]`);
    const detail = this.element.querySelector<HTMLElement>(`[data-detail="${action}"]`);
    if (!button || !detail) {
      throw new Error("未能初始化资源管理器复制路径配置");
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

    const actions: ExplorerAction[] = ["cut", "copy", "paste", "delete", "rename", "new-file", "new-folder"];
    for (const action of actions) {
      this.items[action].addEventListener("click", () => {
        if (!this.currentEntry) {
          return;
        }
        this.options.onAction(action, this.currentEntry);
        this.hide();
      });
    }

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

  private updateCopyItems(entry: FsEntry) {
    updateCopyPathItems(this.copyItems, entry, (path) => this.options.resolveRelativePath(path));
  }

  private applyAvailability() {
    if (!this.availability) {
      return;
    }

    const { isDirectory, canCreate, canCut, canCopy, canPaste, canDelete, canRename } = this.availability;

    const showNewGroup = isDirectory && canCreate;
    this.newGroup.hidden = !showNewGroup;
    this.newGroup.setAttribute("aria-hidden", showNewGroup ? "false" : "true");
    this.newGroup.style.display = showNewGroup ? "" : "none";
    this.items["new-file"].hidden = !showNewGroup;
    this.items["new-folder"].hidden = !showNewGroup;
    this.items["new-file"].setAttribute("aria-hidden", showNewGroup ? "false" : "true");
    this.items["new-folder"].setAttribute("aria-hidden", showNewGroup ? "false" : "true");
    this.items["new-file"].style.display = showNewGroup ? "" : "none";
    this.items["new-folder"].style.display = showNewGroup ? "" : "none";

    this.items.cut.disabled = !canCut;
    this.items.copy.disabled = !canCopy;
    this.items.delete.disabled = !canDelete;
    this.items.rename.disabled = !canRename;
    this.items.paste.disabled = !canPaste;
  }
}
