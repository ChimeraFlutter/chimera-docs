import type { TabId, TabRecord, TabLayoutInfo } from "./types";

interface TabDomOptions {
  container: HTMLElement;
  onActivate: (id: TabId) => void;
  onClose: (id: TabId) => void;
  onContextMenu?: (id: TabId, event: MouseEvent) => void;
}

export class TabDom {
  private elements = new Map<TabId, HTMLDivElement>();
  private activeId: TabId | null = null;

  constructor(private readonly options: TabDomOptions) {}

  upsert(record: TabRecord) {
    const existing = this.elements.get(record.id);
    if (existing) {
      this.updateLabel(existing, record.entry.name);
      existing.dataset.dirty = record.dirty ? "true" : "false";
      return existing;
    }

    const tab = document.createElement("div");
    tab.className = "editor-tab";
    tab.setAttribute("role", "tab");
    tab.dataset.path = record.id;
    tab.innerHTML = `<span class="tab-label">${record.entry.name}</span><button class="tab-close" type="button" aria-label="关闭标签">×</button>`;

    tab.addEventListener("click", (event) => {
      const target = event.target as HTMLElement;
      if (target.classList.contains("tab-close")) {
        return;
      }
      const id = tab.dataset.path as TabId | undefined;
      if (id) {
        this.options.onActivate(id);
      }
    });

    if (this.options.onContextMenu) {
      tab.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const id = tab.dataset.path as TabId | undefined;
        if (id) {
          this.options.onContextMenu?.(id, event);
        }
      });
    }

    const closeBtn = tab.querySelector(".tab-close") as HTMLButtonElement;
    closeBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      const id = tab.dataset.path as TabId | undefined;
      if (id) {
        this.options.onClose(id);
      }
    });

    tab.dataset.dirty = record.dirty ? "true" : "false";

    this.options.container.appendChild(tab);
    this.elements.set(record.id, tab);
    return tab;
  }

  remove(id: TabId) {
    const element = this.elements.get(id);
    if (!element) {
      return;
    }
    if (this.activeId === id) {
      this.activeId = null;
    }
    element.remove();
    this.elements.delete(id);
  }

  reset() {
    for (const element of this.elements.values()) {
      element.remove();
    }
    this.elements.clear();
    this.activeId = null;
  }

  setActive(id: TabId | null) {
    if (this.activeId && this.activeId !== id) {
      const previous = this.elements.get(this.activeId);
      if (previous) {
        previous.classList.remove("active");
        previous.setAttribute("aria-selected", "false");
        previous.tabIndex = -1;
      }
    }

    this.activeId = id;

    if (id) {
      const current = this.elements.get(id);
      if (current) {
        current.classList.add("active");
        current.setAttribute("aria-selected", "true");
        current.tabIndex = 0;
        current.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
  }

  setDirty(id: TabId, dirty: boolean) {
    const element = this.elements.get(id);
    if (!element) {
      return;
    }
    element.dataset.dirty = dirty ? "true" : "false";
  }

  setVisibility(id: TabId, visible: boolean) {
    const element = this.elements.get(id);
    if (!element) {
      return;
    }
    element.dataset.overflow = visible ? "false" : "true";
    element.hidden = !visible;
    element.style.display = visible ? "" : "none";
    element.setAttribute("aria-hidden", visible ? "false" : "true");
  }

  showAll(ids: TabId[]) {
    for (const id of ids) {
      this.setVisibility(id, true);
    }
  }

  getElement(id: TabId) {
    return this.elements.get(id) ?? null;
  }

  getLayoutInfo(order: TabId[]): TabLayoutInfo[] {
    const result: TabLayoutInfo[] = [];
    for (const id of order) {
      const element = this.elements.get(id);
      if (!element) {
        continue;
      }
      const rect = element.getBoundingClientRect();
      result.push({ id, width: rect.width });
    }
    return result;
  }

  private updateLabel(element: HTMLDivElement, label: string) {
    const span = element.querySelector(".tab-label");
    if (span) {
      span.textContent = label;
    }
  }

  rename(oldId: TabId, record: TabRecord) {
    const element = this.elements.get(oldId);
    if (!element) {
      return;
    }
    this.updateLabel(element, record.entry.name);
    element.dataset.path = record.id;
    element.dataset.dirty = record.dirty ? "true" : "false";
    this.elements.delete(oldId);
    this.elements.set(record.id, element);
    if (this.activeId === oldId) {
      this.activeId = record.id;
    }
  }
}
