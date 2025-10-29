import type { DomRefs } from "../ui/domRefs";
import type { Services } from "./setupServices";
import type { FsEntry } from "../core/types";
import { extractName, normalizePathForComparison, normalizePathSeparators, sanitizeWorkspaceRoot } from "../core/utils/path";
import { showConfirmDialog } from "../ui/inputDialog";

export interface WorkspaceState {
  openWorkspace: (path: string, options?: { notify?: boolean }) => Promise<void>;
  openFileEntry: (entry: FsEntry) => Promise<void>;
  getRelativePathFromWorkspace: (path: string) => string | null;
  getWorkspaceRootPath: () => string | null;
  registerOnWorkspaceOpened: (handler: () => void | Promise<void>) => void;
}

export function setupWorkspaceState(
  dom: DomRefs,
  services: Services,
  notify: (message: string) => void,
): WorkspaceState {
  let workspaceRootPath: string | null = null;
  const workspaceListeners: Array<() => void | Promise<void>> = [];

  services.tabContextMenu.setRelativePathResolver(getRelativePathFromWorkspace);
  services.explorer.setRelativePathResolver(getRelativePathFromWorkspace);

  const openWorkspace = async (path: string, options: { notify?: boolean } = {}) => {
    const { notify: shouldNotify = true } = options;
    const previousRoot = workspaceRootPath;
    try {
      if (services.tabManager.hasDirtyTabs()) {
        const dirtyEntries = services.tabManager.getDirtyEntries();
        const names = dirtyEntries.map((entry) => entry.name).join("、");
        const warning = names.length > 0 ? `（${names}）` : "";
        const confirmed = await showConfirmDialog(
          `当前仍有未保存的更改${warning}。切换工作区会丢失这些修改，是否继续？`,
        );
        if (!confirmed) {
          return;
        }
      }
      services.tabManager.reset();
      workspaceRootPath = null;
      await services.explorer.loadRoot(path);
      services.explorer.setSelectHandler(async (entry) => {
        await openFileEntry(entry);
      });
      workspaceRootPath = path;
      services.statusBar.setInfo(`Workspace • ${extractName(path)}`);
      try {
        await services.historyStore.record(path, extractName(path));
      } catch (error) {
        console.error("记录历史记录失败", error);
      }
      for (const listener of workspaceListeners) {
        await listener();
      }
      if (shouldNotify) {
        notify(`已打开文件夹：${path}`);
      }
    } catch (error) {
      workspaceRootPath = previousRoot;
      console.error(error);
      notify(`打开文件夹失败：${(error as Error).message ?? error}`);
    }
  };

  const openFileEntry = async (entry: FsEntry) => {
    const existing = services.tabManager.get(entry.path);
    if (existing) {
      services.tabManager.activate(entry.path);
      return;
    }

    const state = await services.fileViewer.open(entry);
    if (!state) {
      return;
    }

    services.tabManager.upsert(entry, state);
    if (dom.refreshButton) {
      dom.refreshButton.disabled = false;
    }
  };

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

  const registerOnWorkspaceOpened = (handler: () => void | Promise<void>) => {
    workspaceListeners.push(handler);
  };

  function getWorkspaceRootPath() {
    if (!workspaceRootPath) {
      return null;
    }
    return sanitizeWorkspaceRoot(workspaceRootPath);
  }

  return {
    openWorkspace,
    openFileEntry,
    getRelativePathFromWorkspace,
    getWorkspaceRootPath,
    registerOnWorkspaceOpened,
  };
}
