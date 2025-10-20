import { createDropHandler } from "../core/services/dropHandler";
import { NativeFileDrop } from "../ui/nativeFileDrop";
import type { DomRefs } from "../ui/domRefs";
import type { WorkspaceState } from "./setupWorkspaceState";

export function setupDragAndDrop(
  dom: DomRefs,
  workspace: WorkspaceState,
  notify: (message: string) => void,
) {
  const handleDroppedPaths = createDropHandler({
    notify,
    openWorkspace: workspace.openWorkspace,
    openFileEntry: workspace.openFileEntry,
  });

  new NativeFileDrop(dom.dropOverlay, handleDroppedPaths, notify);

  window.addEventListener("dragover", (event) => {
    event.preventDefault();
  });

  window.addEventListener("drop", (event) => {
    event.preventDefault();
  });
}
