import { invoke } from "@tauri-apps/api/core";
import type { FsEntry } from "../core/types";
import { extractName } from "../core/utils/path";
import { resolveFileIcon } from "../core/utils/fileType";

export type ExplorerSelectHandler = (entry: FsEntry) => void;

interface ExplorerNodeRefs {
  wrapper: HTMLElement;
  node: HTMLElement;
}

export class Explorer {
  private selectedNode: HTMLElement | null = null;
  private loadedDirectories = new Set<string>();
  private onSelect: ExplorerSelectHandler;

  constructor(
    private container: HTMLElement,
    onSelect: ExplorerSelectHandler,
    private notify: (message: string) => void,
  ) {
    this.onSelect = onSelect;
  }

  setSelectHandler(handler: ExplorerSelectHandler) {
    this.onSelect = handler;
  }

  async loadRoot(path: string) {
    this.container.innerHTML = "";
    this.selectedNode = null;
    this.loadedDirectories.clear();

    const rootEntry: FsEntry = {
      name: extractName(path),
      path,
      kind: "directory",
    };
    const { node, wrapper } = this.createNodeWithWrapper(rootEntry, 0);
    node.dataset.expanded = "true";
    wrapper.classList.remove("hidden");
    this.container.append(node, wrapper);
    await this.populateDirectory(rootEntry, wrapper, 1);
  }

  private createNodeWithWrapper(entry: FsEntry, depth: number): ExplorerNodeRefs {
    const node = this.createNode(entry, depth);
    const wrapper = document.createElement("div");
    wrapper.className = "tree-children hidden";
    node.after(wrapper);
    return { node, wrapper };
  }

  private async populateDirectory(entry: FsEntry, wrapper: HTMLElement, depth: number) {
    try {
      const entries = await invoke<FsEntry[]>("read_directory", { path: entry.path });
      wrapper.innerHTML = "";
      const fragment = document.createDocumentFragment();

      for (const item of entries) {
        const childNode = this.createNode(item, depth);
        fragment.appendChild(childNode);
        if (item.kind === "directory") {
          const childWrapper = document.createElement("div");
          childWrapper.className = "tree-children hidden";
          fragment.appendChild(childWrapper);
        }
      }

      wrapper.appendChild(fragment);
      this.loadedDirectories.add(entry.path);
    } catch (error) {
      console.error(error);
      this.notify(`读取目录失败：${(error as Error).message ?? error}`);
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

    node.append(caret, icon, label);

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

    const expanded = node.dataset.expanded === "true";
    if (expanded) {
      node.dataset.expanded = "false";
      wrapper.classList.add("hidden");
      return;
    }

    node.dataset.expanded = "true";
    wrapper.classList.remove("hidden");

    if (!this.loadedDirectories.has(entry.path)) {
      await this.populateDirectory(entry, wrapper, this.getDepth(node) + 1);
    }
  }

  private getDepth(node: HTMLElement) {
    const value = Number.parseInt(node.style.paddingLeft.replace("px", ""), 10);
    return Number.isNaN(value) ? 0 : Math.floor(value / 14);
  }

  private selectNode(node: HTMLElement) {
    if (this.selectedNode) {
      this.selectedNode.dataset.selected = "false";
      this.selectedNode.style.removeProperty("--selection-width");
    }
    node.dataset.selected = "true";
    node.style.setProperty("--selection-width", `${node.scrollWidth}px`);
    this.selectedNode = node;
  }
}
