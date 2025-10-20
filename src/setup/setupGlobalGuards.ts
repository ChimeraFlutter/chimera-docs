import type { Services } from "./setupServices";

export function setupGlobalGuards(services: Services) {
  window.addEventListener("beforeunload", (event) => {
    if (services.tabManager.hasDirtyTabs()) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
}
