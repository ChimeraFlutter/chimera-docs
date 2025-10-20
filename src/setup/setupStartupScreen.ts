import type { DomRefs } from "../ui/domRefs";
import { StartupScreen } from "../ui/startupScreen";
import type { Notification } from "../ui/notification";
import type { Services } from "./setupServices";
import type { WorkspaceState } from "./setupWorkspaceState";

export interface StartupScreenSetup {
  startupScreen: StartupScreen;
}

export function setupStartupScreen(
  dom: DomRefs,
  services: Services,
  workspace: WorkspaceState,
  notifier: Notification,
  selectAndOpenFolder: () => Promise<void>,
): StartupScreenSetup {
  const startupScreen = new StartupScreen(
    dom.startupScreenEl,
    dom.startupHistoryList,
    dom.startupHistoryEmpty,
    dom.startupOpenButton!,
    notifier,
    services.historyStore,
  );

  startupScreen.setOpenFolderFlow(() => selectAndOpenFolder());
  startupScreen.setOpenWorkspaceHandler(async (path) => {
    await workspace.openWorkspace(path);
  });

  workspace.registerOnWorkspaceOpened(() => {
    void startupScreen.handleWorkspaceOpened();
  });

  void startupScreen.initialize();

  return { startupScreen };
}
