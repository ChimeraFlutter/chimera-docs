import type { FsEntry } from "../core/types";

export type ClipboardMode = "cut" | "copy";

export interface ClipboardState {
  mode: ClipboardMode;
  entry: FsEntry;
}

export class ExplorerClipboard {
  private state: ClipboardState | null = null;

  set(entry: FsEntry, mode: ClipboardMode) {
    this.state = { entry, mode };
  }

  clear() {
    this.state = null;
  }

  get() {
    return this.state;
  }

  isCut(entryPath: string) {
    return this.state?.mode === "cut" && this.state.entry.path === entryPath;
  }
}
