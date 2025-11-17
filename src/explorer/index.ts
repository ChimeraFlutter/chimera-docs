import { invoke } from "@tauri-apps/api/core";
import type { FsEntry, ExplorerState } from "../core/types";
import { extractName, getParentDirectory, normalizePathForComparison } from "../core/utils/path";
import { resolveFileIcon } from "../core/utils/fileType";
import { ExplorerContextMenu, type ExplorerAction, type ExplorerMenuAvailability } from "../ui/context/explorerContextMenu";
import { ExplorerClipboard, type ClipboardState } from "./clipboard";
import type { TabManager } from "../ui/tabs/TabManager";
import type { FileViewer } from "../ui/fileViewer";
import { showInputDialog, showConfirmDialog } from "../ui/inputDialog";
import type { ExplorerStateStore } from "../core/services/explorerStateStore";
import { debounce } from "../core/utils/debounce";

export type ExplorerSelectHandler = (entry: FsEntry) => void;

interface ExplorerNodeRefs {
  wrapper: HTMLElement;
  node: HTMLElement;
}

export class Explorer {
  private selectedNode: HTMLElement | null = null;
  private loadedDirectories = new Set<string>();
  private onSelect: ExplorerSelectHandler;
  private clipboard = new ExplorerClipboard();
  private menu: ExplorerContextMenu;
  private relativePathResolver: (path: string) => string | null = () => null;
  private workspaceRoot: string | null = null;
  private saveStateDebounced: () => void;

  constructor(
    private container: HTMLElement,
    onSelect: ExplorerSelectHandler,
    private notify: (message: string) => void,
    private deps: {
      copyToClipboard: (value: string) => Promise<void>;
      tabManager: TabManager;
      fileViewer: FileViewer;
    },
    private stateStore: ExplorerStateStore,
  ) {
    this.onSelect = onSelect;
    this.menu = new ExplorerContextMenu({
      notify: this.notify,
      copyToClipboard: this.deps.copyToClipboard,
      resolveRelativePath: (path) => this.relativePathResolver(path),
      onAction: (action, entry) => {
        void this.handleAction(action, entry);
      },
    });

    // 创建防抖保存函数
    this.saveStateDebounced = debounce(() => {
      void this.saveState();
    }, 500);

    // 监听滚动事件
    this.container.addEventListener("scroll", () => {
      this.saveStateDebounced();
    });
  }

  setSelectHandler(handler: ExplorerSelectHandler) {
    this.onSelect = handler;
  }

  setRelativePathResolver(resolver: (path: string) => string | null) {
    this.relativePathResolver = resolver;
  }

  async loadRoot(path: string) {
    this.container.innerHTML = "";
    this.selectedNode = null;
    this.loadedDirectories.clear();
    this.workspaceRoot = path;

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

    // 异步加载并恢复状态
    void this.restoreState();
  }

  async refreshWorkspace() {
    if (!this.workspaceRoot) {
      return;
    }

    // 先保存当前状态到持久化存储
    await this.saveState();

    // 重新加载根目录（loadRoot 会自动调用 restoreState）
    await this.loadRoot(this.workspaceRoot);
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

    node.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.selectNode(node);
      const availability = this.computeAvailability(entry);
      this.menu.open(entry, availability, event);
    });

    if (entry.kind === "directory") {
      node.addEventListener("click", async (event) => {
        event.stopPropagation();
        this.selectNode(node);
        await this.toggleDirectory(node, entry);
      });
      node.addEventListener("keydown", async (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          this.selectNode(node);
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
      this.saveStateDebounced(); // 触发保存
      return;
    }

    node.dataset.expanded = "true";
    wrapper.classList.remove("hidden");

    if (!this.loadedDirectories.has(entry.path)) {
      await this.populateDirectory(entry, wrapper, this.getDepth(node) + 1);
    }

    this.saveStateDebounced(); // 触发保存
  }

  private getDepth(node: HTMLElement) {
    const value = Number.parseInt(node.style.paddingLeft.replace("px", ""), 10);
    return Number.isNaN(value) ? 0 : Math.floor(value / 14);
  }

  private selectNode(node: HTMLElement) {
    if (this.selectedNode) {
      this.selectedNode.dataset.selected = "false";
    }
    node.dataset.selected = "true";
    this.selectedNode = node;
    this.saveStateDebounced(); // 触发保存
  }

  private async handleAction(action: ExplorerAction, entry: FsEntry) {
    switch (action) {
      case "cut":
        this.clipboard.set({ ...entry }, "cut");
        this.notify(`已剪切：${entry.name}`);
        break;
      case "copy":
        this.clipboard.set({ ...entry }, "copy");
        this.notify(`已复制：${entry.name}`);
        break;
      case "paste":
        await this.handlePaste(entry);
        break;
      case "delete":
        await this.handleDelete(entry);
        break;
      case "rename":
        await this.handleRename(entry);
        break;
      case "new-file":
        if (entry.kind === "directory") {
          await this.handleCreate(entry, "file");
        }
        break;
      case "new-folder":
        if (entry.kind === "directory") {
          await this.handleCreate(entry, "directory");
        }
        break;
      default:
        break;
    }
  }

  private computeAvailability(entry: FsEntry): ExplorerMenuAvailability {
    const isDirectory = entry.kind === "directory";
    return {
      canCut: !this.isWorkspaceRoot(entry.path),
      canCopy: true,
      canPaste: this.canPaste(entry),
      canDelete: !this.isWorkspaceRoot(entry.path),
      canRename: !this.isWorkspaceRoot(entry.path),
      canCreate: isDirectory,
      isDirectory,
    };
  }

  private canPaste(entry: FsEntry) {
    const state = this.clipboard.get();
    if (!state) {
      return false;
    }
    const destination = entry.kind === "directory" ? entry.path : getParentDirectory(entry.path);
    if (!destination) {
      return false;
    }
    return this.isValidPasteTarget(destination, state);
  }

  private isValidPasteTarget(destination: string, state: ClipboardState | null) {
    if (!state) {
      return false;
    }
    const dest = destination;
    if (state.mode === "cut") {
      const parent = getParentDirectory(state.entry.path);
      if (parent && this.isSamePath(parent, dest)) {
        return false;
      }
      if (this.isDescendant(state.entry.path, dest)) {
        return false;
      }
    }
    if (state.entry.kind === "directory" && this.isDescendant(state.entry.path, dest)) {
      return false;
    }
    if (this.isWorkspaceRoot(state.entry.path) && state.mode === "cut") {
      return false;
    }
    return true;
  }

  private isWorkspaceRoot(path: string) {
    if (!this.workspaceRoot) {
      return false;
    }
    return this.isSamePath(this.workspaceRoot, path);
  }

  private isSamePath(a: string | null, b: string | null) {
    if (!a || !b) {
      return false;
    }
    return normalizePathForComparison(a) === normalizePathForComparison(b);
  }

  private isDescendant(parent: string, candidate: string) {
    const parentNorm = normalizePathForComparison(parent);
    let candidateNorm = normalizePathForComparison(candidate);
    if (parentNorm.length === 0) {
      return candidateNorm.length >= 1;
    }
    if (candidateNorm === parentNorm) {
      return true;
    }
    if (!candidateNorm.startsWith(parentNorm)) {
      return false;
    }
    candidateNorm = candidateNorm.slice(parentNorm.length);
    return candidateNorm.startsWith("/");
  }

  private async handlePaste(target: FsEntry) {
    const state = this.clipboard.get();
    if (!state) {
      this.notify("剪贴板为空");
      return;
    }
    const destination = target.kind === "directory" ? target.path : getParentDirectory(target.path);
    if (!destination) {
      this.notify("无法确定粘贴位置");
      return;
    }
    if (!this.isValidPasteTarget(destination, state)) {
      this.notify("无法粘贴到该位置");
      return;
    }
    try {
      if (state.mode === "copy") {
        await invoke<string>("copy_path", { source: state.entry.path, destination });
        this.notify("已完成复制");
        await this.refreshDirectory(destination);
      } else {
        const newPath = await invoke<string>("move_path", { source: state.entry.path, destination });
        const updated: FsEntry = { ...state.entry, path: newPath, name: extractName(newPath) };
        await this.handlePostMove(state.entry, updated);
        this.clipboard.clear();
        this.notify("已完成移动");
      }
    } catch (error) {
      console.error(error);
      this.notify(`粘贴失败：${(error as Error).message ?? error}`);
    }
  }

  private async handleDelete(entry: FsEntry) {
    if (this.isWorkspaceRoot(entry.path)) {
      this.notify("无法删除工作区根目录");
      return;
    }
    const caution = entry.kind === "directory"
      ? `删除文件夹"${entry.name}"将移除其所有内容，确定继续吗？`
      : `删除文件"${entry.name}"后无法恢复，确定继续吗？`;
    const confirmed = await showConfirmDialog(caution);
    if (!confirmed) {
      return;
    }
    const tab = this.deps.tabManager.get(entry.path);
    if (tab?.dirty) {
      const dirtyConfirmed = await showConfirmDialog(`文件"${entry.name}"存在未保存的更改，删除将丢失这些内容，仍要继续吗？`);
      if (!dirtyConfirmed) {
        return;
      }
      this.deps.tabManager.markDirty(entry.path, false);
    }
    try {
      await invoke("delete_path", { path: entry.path });
      const parent = getParentDirectory(entry.path) ?? this.workspaceRoot;
      if (parent) {
        await this.refreshDirectory(parent);
      }
      if (tab) {
        this.deps.tabManager.close(tab.id);
      }
      if (this.selectedNode?.dataset.path === entry.path) {
        this.selectedNode = null;
      }
      if (this.clipboard.get()?.entry.path === entry.path) {
        this.clipboard.clear();
      }
      if (entry.kind === "directory") {
        this.loadedDirectories.delete(entry.path);
      }
      this.notify(`已删除：${entry.name}`);
    } catch (error) {
      console.error(error);
      this.notify(`删除失败：${(error as Error).message ?? error}`);
    }
  }

  private async handleRename(entry: FsEntry) {
    if (this.isWorkspaceRoot(entry.path)) {
      this.notify("无法重命名工作区根目录");
      return;
    }
    const value = await showInputDialog("输入新名称", entry.name);
    if (value == null) {
      return;
    }
    const name = value.trim();
    if (!name) {
      this.notify("名称不能为空");
      return;
    }
    if (name === entry.name) {
      return;
    }
    if (/[\\/]/.test(name)) {
      this.notify("名称中不能包含斜杠");
      return;
    }
    try {
      const newPath = await invoke<string>("rename_path", { path: entry.path, name });
      const updated: FsEntry = { ...entry, name, path: newPath };
      await this.handlePostRename(entry, updated);
      this.notify(`已重命名为：${name}`);
    } catch (error) {
      console.error(error);
      this.notify(`重命名失败：${(error as Error).message ?? error}`);
    }
  }

  private async handleCreate(target: FsEntry, type: "file" | "directory") {
    if (target.kind !== "directory") {
      this.notify("仅能在文件夹中创建新项目");
      return;
    }
    const label = type === "file" ? "文件" : "文件夹";
    const value = await showInputDialog(`请输入${label}名称`);
    if (value == null) {
      return;
    }
    const name = value.trim();
    if (!name) {
      this.notify("名称不能为空");
      return;
    }
    if (/[\\/]/.test(name)) {
      this.notify("名称中不能包含斜杠");
      return;
    }
    const command = type === "file" ? "create_file" : "create_directory";
    try {
      const newPath = await invoke<string>(command, { parent: target.path, name });
      if (target.kind === "directory") {
        await this.refreshDirectory(target.path);
        const node = this.findNodeByPath(newPath);
        if (node) {
          this.selectNode(node);
        }
      }
      this.notify(`已创建${label}：${name}`);
    } catch (error) {
      console.error(error);
      this.notify(`创建${label}失败：${(error as Error).message ?? error}`);
    }
  }

  private async handlePostMove(original: FsEntry, next: FsEntry) {
    const sourceParent = getParentDirectory(original.path);
    const targetParent = getParentDirectory(next.path);
    if (sourceParent) {
      await this.refreshDirectory(sourceParent);
    }
    if (targetParent && !this.isSamePath(sourceParent, targetParent)) {
      await this.refreshDirectory(targetParent);
    }
    if (original.kind === "directory") {
      this.loadedDirectories.delete(original.path);
    }
    await this.updateOpenEntry(original, next);
    this.updateSelectionAfterChange(original.path, next.path);
  }

  private async handlePostRename(original: FsEntry, next: FsEntry) {
    const parent = getParentDirectory(next.path) ?? this.workspaceRoot;
    if (parent) {
      await this.refreshDirectory(parent);
    }
    if (original.kind === "directory") {
      this.loadedDirectories.delete(original.path);
    }
    await this.updateOpenEntry(original, next);
    this.updateSelectionAfterChange(original.path, next.path);
  }

  private async updateOpenEntry(original: FsEntry, next: FsEntry) {
    const tab = this.deps.tabManager.get(original.path);
    if (tab) {
      const renamed = this.deps.tabManager.rename(original.path, next);
      if (renamed && this.deps.fileViewer.entry?.path === original.path) {
        this.deps.fileViewer.updateEntry(next);
      }
    } else if (this.deps.fileViewer.entry?.path === original.path) {
      this.deps.fileViewer.updateEntry(next);
    }
  }

  private updateSelectionAfterChange(oldPath: string, newPath: string) {
    if (this.selectedNode?.dataset.path === oldPath) {
      const node = this.findNodeByPath(newPath);
      if (node) {
        this.selectNode(node);
      } else {
        this.selectedNode = null;
      }
    }
  }

  private async refreshDirectory(path: string) {
    const node = this.findNodeByPath(path);
    if (!node) {
      return;
    }
    const wrapper = node.nextElementSibling as HTMLElement | null;
    if (!wrapper || !wrapper.classList.contains("tree-children")) {
      return;
    }
    try {
      const entry = await invoke<FsEntry>("path_info", { path });
      await this.populateDirectory(entry, wrapper, this.getDepth(node) + 1);
    } catch (error) {
      console.error(error);
      this.notify(`刷新目录失败：${(error as Error).message ?? error}`);
    }
  }

  private findNodeByPath(path: string) {
    const nodes = this.container.querySelectorAll<HTMLElement>(".tree-node");
    for (const node of nodes) {
      if (node.dataset.path === path) {
        return node;
      }
    }
    return null;
  }

  /**
   * Reveal and highlight a folder in the explorer
   * @param path - Absolute path to the folder
   * @returns Promise<boolean> - true if successful, false otherwise
   */
  async revealInExplorer(path: string): Promise<boolean> {
    // Validate that we have a workspace root
    if (!this.workspaceRoot) {
      console.error("Cannot reveal in explorer: no workspace root");
      return false;
    }

    // Normalize paths for comparison
    const normalizedPath = normalizePathForComparison(path);
    const normalizedRoot = normalizePathForComparison(this.workspaceRoot);

    // Check if path is within workspace
    if (!normalizedPath.startsWith(normalizedRoot)) {
      console.error("Path is not within workspace:", path);
      return false;
    }

    try {
      // Get entry info to verify it exists
      const entry = await invoke<FsEntry>("path_info", { path });

      // If it's a file, get the parent directory to reveal
      let targetPath = path;
      if (entry.kind === "file") {
        const parent = getParentDirectory(path);
        if (!parent) {
          console.error("Cannot get parent directory for file:", path);
          return false;
        }
        targetPath = parent;
      }

      // Build path hierarchy from root to target
      const pathSegments: string[] = [];
      let currentPath = targetPath;

      while (currentPath && normalizePathForComparison(currentPath) !== normalizedRoot) {
        pathSegments.unshift(currentPath);
        const parent = getParentDirectory(currentPath);
        if (!parent) break;
        currentPath = parent;
      }

      // Expand folders from root to target
      for (const segmentPath of pathSegments) {
        const node = this.findNodeByPath(segmentPath);
        if (!node) {
          console.error("Cannot find node for path:", segmentPath);
          return false;
        }

        // Only expand if it's a directory and not already expanded
        if (node.dataset.kind === "directory" && node.dataset.expanded !== "true") {
          const segmentEntry: FsEntry = {
            name: node.dataset.name || extractName(segmentPath),
            path: segmentPath,
            kind: "directory",
          };
          await this.toggleDirectory(node, segmentEntry);
        }
      }

      // Find the target node again (it should be visible now)
      // If original path was a file, find the file node; otherwise find the directory node
      const targetNode = this.findNodeByPath(path);
      if (!targetNode) {
        console.error("Target node not found after expansion:", path);
        return false;
      }

      // Select and highlight the node
      this.selectNode(targetNode);

      // Scroll into view with smooth behavior
      targetNode.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });

      // Add temporary highlight animation
      targetNode.classList.add("revealed");
      setTimeout(() => {
        targetNode.classList.remove("revealed");
      }, 1500);

      return true;
    } catch (error) {
      console.error("Failed to reveal in explorer:", error);
      return false;
    }
  }

  /**
   * 捕获当前资源管理器状态
   */
  private captureState(): ExplorerState | null {
    if (!this.workspaceRoot) {
      return null;
    }

    // 收集展开的目录路径
    const expandedPaths: string[] = [];
    const nodes = this.container.querySelectorAll<HTMLElement>('.tree-node[data-kind="directory"][data-expanded="true"]');
    for (const node of nodes) {
      if (node.dataset.path && node.dataset.path !== this.workspaceRoot) {
        expandedPaths.push(node.dataset.path);
      }
    }

    // 获取选中的路径
    const selectedPath = this.selectedNode?.dataset.path || null;

    // 获取滚动位置
    const scrollTop = this.container.scrollTop;
    const scrollLeft = this.container.scrollLeft;

    return {
      workspaceRoot: this.workspaceRoot,
      expandedPaths,
      selectedPath,
      scrollTop,
      scrollLeft,
      lastSavedAt: new Date().toISOString(),
    };
  }

  /**
   * 保存当前状态
   */
  private async saveState() {
    const state = this.captureState();
    if (!state) {
      return;
    }

    await this.stateStore.save(state);
  }

  /**
   * 恢复保存的状态
   */
  private async restoreState() {
    if (!this.workspaceRoot) {
      return;
    }

    const state = await this.stateStore.load(this.workspaceRoot);
    if (!state) {
      return;
    }

    // 恢复展开状态
    for (const path of state.expandedPaths) {
      const node = this.findNodeByPath(path);
      if (node && node.dataset.kind === "directory") {
        const entry: FsEntry = {
          name: extractName(path),
          path,
          kind: "directory",
        };
        await this.toggleDirectory(node, entry);
      }
    }

    // 恢复选中状态
    if (state.selectedPath) {
      const node = this.findNodeByPath(state.selectedPath);
      if (node) {
        this.selectNode(node);
      }
    }

    // 恢复滚动位置
    this.container.scrollTop = state.scrollTop;
    this.container.scrollLeft = state.scrollLeft;
  }
}
