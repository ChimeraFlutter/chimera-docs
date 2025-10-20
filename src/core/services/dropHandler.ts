import { invoke } from "@tauri-apps/api/core";
import type { FsEntry } from "../types";
import { getParentDirectory, normalizePathForComparison } from "../utils/path";

export async function getPathInfo(path: string): Promise<FsEntry | null> {
  try {
    return await invoke<FsEntry>("path_info", { path });
  } catch (error) {
    console.error(error);
    return null;
  }
}

interface DropHandlerDeps {
  notify: (message: string) => void;
  openWorkspace: (path: string, options?: { notify?: boolean }) => Promise<void>;
  openFileEntry: (entry: FsEntry) => Promise<void>;
}

export function createDropHandler({ notify, openWorkspace, openFileEntry }: DropHandlerDeps) {
  return async function handleDroppedPaths(paths: string[]) {
    if (paths.length === 0) {
      return;
    }

    const inspected = await Promise.all(
      paths.map(async (rawPath) => {
        const info = await getPathInfo(rawPath);
        return info ? { info, rawPath } : null;
      }),
    );

    const validEntries = inspected.filter((item): item is { info: FsEntry; rawPath: string } => item !== null);
    if (validEntries.length === 0) {
      notify("拖放的项目不受支持");
      return;
    }

    const directoryEntry = validEntries.find((item) => item.info.kind === "directory");
    if (directoryEntry) {
      await openWorkspace(directoryEntry.info.path);
      return;
    }

    const files = validEntries.filter((item) => item.info.kind === "file").map((item) => item.info);
    if (files.length === 0) {
      notify("拖放的项目不受支持");
      return;
    }

    const parentPath = getParentDirectory(files[0].path);
    if (!parentPath) {
      notify("无法确定文件所在的文件夹");
      return;
    }

    await openWorkspace(parentPath, { notify: false });

    const normalizedParent = normalizePathForComparison(parentPath);
    let openedCount = 0;

    for (const fileEntry of files) {
      const fileParent = getParentDirectory(fileEntry.path);
      if (!fileParent) {
        continue;
      }
      if (normalizePathForComparison(fileParent) !== normalizedParent) {
        continue;
      }
      await openFileEntry(fileEntry);
      openedCount += 1;
    }

    if (openedCount === 0) {
      notify("未能打开拖放的文件");
    } else if (openedCount === 1) {
      notify(`已打开文件：${files[0].name}`);
    } else {
      notify(`已打开 ${openedCount} 个文件`);
    }
  };
}
