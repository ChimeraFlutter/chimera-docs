import type { Services } from "./setupServices";

export function setupKeyboardShortcuts(services: Services) {
  document.addEventListener("keydown", async (event) => {
    if (event.defaultPrevented) {
      return;
    }
    const isSaveKey = (event.key === "s" || event.key === "S") && (event.metaKey || event.ctrlKey);
    if (!isSaveKey) {
      return;
    }
    event.preventDefault();
    await services.fileViewer.save();
  });
}
