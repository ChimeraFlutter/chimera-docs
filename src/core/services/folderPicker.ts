import { invoke } from "@tauri-apps/api/core";

interface FolderPickerDeps {
  onOpen: (path: string) => Promise<void>;
  notify: (message: string) => void;
}

export function createFolderPicker({ onOpen, notify }: FolderPickerDeps) {
  let selecting = false;

  async function selectAndOpen() {
    if (selecting) {
      return;
    }
    selecting = true;
    try {
      const chosenPath = await pickFolder();
      if (!chosenPath) {
        return;
      }
      await onOpen(chosenPath);
    } catch (error) {
      console.error("选择文件夹时出错", error);
      notify(`打开文件夹失败：${(error as Error).message ?? error}`);
    } finally {
      selecting = false;
    }
  }

  async function pickFolder() {
    try {
      const result = await invokeWithRetry<string | null>("pick_folder", {}, 3);
      return result ?? null;
    } catch (error) {
      console.error(error);
      notify(`打开文件夹失败：${(error as Error).message ?? error}`);
      return null;
    }
  }

  return {
    selectAndOpen,
  };
}

async function invokeWithRetry<T>(command: string, args: Record<string, unknown>, retries = 1) {
  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      return await invoke<T>(command, args);
    } catch (error) {
      attempt += 1;
      const message = String((error as Error)?.message ?? error ?? "");
      const transient = /not\s+ready/i.test(message) || /initializing/i.test(message);
      if (!transient || attempt > retries) {
        throw error;
      }
      await delay(150 * attempt);
    }
  }
}

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
