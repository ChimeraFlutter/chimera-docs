import { createFolderPicker } from "../core/services/folderPicker";
import type { WorkspaceState } from "./setupWorkspaceState";

export interface FolderPickerSetup {
  selectAndOpenFolder: () => Promise<void>;
}

export function setupFolderPicker(
  workspace: WorkspaceState,
  notify: (message: string) => void,
): FolderPickerSetup {
  const picker = createFolderPicker({
    onOpen: (path) => workspace.openWorkspace(path),
    notify,
  });

  return {
    selectAndOpenFolder: picker.selectAndOpen,
  };
}
