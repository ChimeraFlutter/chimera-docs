import type { TabId, TabRecord } from "./types";

interface OverflowMenuOptions {
  host: HTMLElement | null;
  onSelect: (id: TabId) => void;
  onClose: (id: TabId) => void;
  getRecord: (id: TabId) => TabRecord | null;
}

interface MenuItemView {
  id: TabId;
  label: string;
  badge: string;
  dirty: boolean;
  active: boolean;
}

export class OverflowMenu {
  private button: HTMLButtonElement | null = null;
  private panel: HTMLDivElement | null = null;
  private list: HTMLDivElement | null = null;
  private visible = false;
  private items: MenuItemView[] = [];

  constructor(private readonly options: OverflowMenuOptions) {
    if (options.host) {
      this.setup();
    }
  }

  dispose() {
    if (this.button) {
      this.button.removeEventListener("click", this.handleToggleClick);
    }
    document.removeEventListener("pointerdown", this.handleDocumentPointerDown);
    document.removeEventListener("keydown", this.handleDocumentKeyDown);
    window.removeEventListener("blur", this.handleWindowBlur);
    window.removeEventListener("resize", this.handleWindowResize);
    if (this.panel) {
      this.panel.remove();
    }
    this.panel = null;
    this.list = null;
    this.button = null;
  }

  setItems(ids: TabId[], activeId: TabId | null) {
    this.items = ids
      .map((id) => this.createMenuItem(id, activeId))
      .filter((item): item is MenuItemView => Boolean(item));
    this.refresh();
  }

  setHasOverflow(hasOverflow: boolean) {
    if (!this.button) {
      return;
    }
    this.button.hidden = !hasOverflow;
    this.button.setAttribute("aria-hidden", hasOverflow ? "false" : "true");
    if (!hasOverflow) {
      this.hide();
      this.button.setAttribute("aria-expanded", "false");
    }
  }

  hide() {
    if (!this.visible) {
      return;
    }
    this.visible = false;
    if (this.panel && this.button) {
      this.panel.hidden = true;
      this.panel.dataset.visible = "false";
      this.panel.style.visibility = "hidden";
      this.button.dataset.active = "false";
      this.button.setAttribute("aria-expanded", "false");
    }
  }

  getToggleElement() {
    return this.button;
  }

  private setup() {
    const host = this.options.host;
    if (!host) {
      return;
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = "tab-overflow-toggle";
    button.id = "tab-overflow-toggle";
    button.title = "更多标签";
    button.setAttribute("aria-haspopup", "true");
    button.setAttribute("aria-expanded", "false");
    button.hidden = true;
    button.textContent = "▾";

    host.insertBefore(button, host.firstChild ?? null);

    const panel = document.createElement("div");
    panel.className = "tab-overflow-panel";
    panel.hidden = true;
    panel.dataset.visible = "false";
    panel.setAttribute("role", "menu");

    const list = document.createElement("div");
    list.className = "tab-overflow-list";
    panel.appendChild(list);
    document.body.appendChild(panel);

    button.addEventListener("click", this.handleToggleClick);
    document.addEventListener("pointerdown", this.handleDocumentPointerDown);
    document.addEventListener("keydown", this.handleDocumentKeyDown);
    window.addEventListener("blur", this.handleWindowBlur);
    window.addEventListener("resize", this.handleWindowResize);

    this.button = button;
    this.panel = panel;
    this.list = list;
  }

  private refresh() {
    if (!this.list) {
      return;
    }
    this.list.innerHTML = "";
    for (const item of this.items) {
      const row = document.createElement("div");
      row.className = "tab-overflow-item";
      row.dataset.path = item.id;
      row.dataset.active = item.active ? "true" : "false";
      row.dataset.dirty = item.dirty ? "true" : "false";

      const button = document.createElement("button");
      button.type = "button";
      button.className = "tab-overflow-entry";
      button.addEventListener("click", () => {
        this.options.onSelect(item.id);
        this.hide();
      });

      const badge = document.createElement("span");
      badge.className = "tab-overflow-badge";
      badge.textContent = item.badge;

      const label = document.createElement("span");
      label.className = "tab-overflow-label";
      label.textContent = item.label;

      button.append(badge, label);

      const close = document.createElement("button");
      close.type = "button";
      close.className = "tab-overflow-close";
      close.setAttribute("aria-label", `关闭 ${item.label}`);
      close.textContent = "×";
      close.addEventListener("click", (event) => {
        event.stopPropagation();
        this.options.onClose(item.id);
      });

      row.append(button, close);
      this.list.appendChild(row);
    }

    if (this.visible && this.panel && this.button) {
      this.positionPanel();
    }
  }

  private handleToggleClick = (event: MouseEvent) => {
    event.stopPropagation();
    if (!this.button || !this.panel) {
      return;
    }
    if (this.visible) {
      this.hide();
    } else {
      if (this.items.length === 0) {
        return;
      }
      this.panel.hidden = false;
      this.panel.dataset.visible = "true";
      this.panel.style.visibility = "hidden";
      this.positionPanel();
      this.panel.style.visibility = "visible";
      this.visible = true;
      this.button.dataset.active = "true";
      this.button.setAttribute("aria-expanded", "true");
    }
  };

  private handleDocumentPointerDown = (event: PointerEvent) => {
    if (!this.visible) {
      return;
    }
    const target = event.target as Node;
    if (this.panel && !this.panel.contains(target) && this.button && !this.button.contains(target)) {
      this.hide();
    }
  };

  private handleDocumentKeyDown = (event: KeyboardEvent) => {
    if (!this.visible) {
      return;
    }
    if (event.key === "Escape") {
      this.hide();
    }
  };

  private handleWindowBlur = () => {
    if (this.visible) {
      this.hide();
    }
  };

  private handleWindowResize = () => {
    if (this.visible) {
      this.positionPanel();
    }
  };

  private positionPanel() {
    if (!this.panel || !this.button) {
      return;
    }
    const margin = 8;
    const rect = this.button.getBoundingClientRect();
    const panelRect = this.panel.getBoundingClientRect();

    let left = rect.left;
    let top = rect.bottom + margin;

    if (left + panelRect.width + margin > window.innerWidth) {
      left = Math.max(margin, window.innerWidth - panelRect.width - margin);
    }

    if (top + panelRect.height + margin > window.innerHeight) {
      top = Math.max(margin, window.innerHeight - panelRect.height - margin);
    }

    this.panel.style.left = `${left}px`;
    this.panel.style.top = `${top}px`;
  }

  private createMenuItem(id: TabId, activeId: TabId | null): MenuItemView | null {
    const record = this.options.getRecord(id);
    if (!record) {
      return null;
    }
    return {
      id,
      label: record.entry.name,
      badge: this.getBadge(record.entry.name),
      dirty: record.dirty,
      active: record.id === activeId,
    };
  }

  private getBadge(name: string) {
    const dotIndex = name.lastIndexOf(".");
    if (dotIndex > 0 && dotIndex < name.length - 1) {
      return name.slice(dotIndex + 1, dotIndex + 4).toUpperCase();
    }
    return name.slice(0, 3).toUpperCase();
  }
}
