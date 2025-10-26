/// <reference types="vite/client" />

import { writeClipboardText } from "./core/services/clipboard";
import { setupDom } from "./setup/setupDom";
import { setupNotifications } from "./setup/setupNotifications";
import { setupServices } from "./setup/setupServices";
import { setupWorkspaceState } from "./setup/setupWorkspaceState";
import { setupFolderPicker } from "./setup/setupFolderPicker";
import { setupStartupScreen } from "./setup/setupStartupScreen";
import { setupBindings } from "./setup/setupBindings";
import { setupKeyboardShortcuts } from "./setup/setupKeyboardShortcuts";
import { setupDragAndDrop } from "./setup/setupDragAndDrop";
import { setupGlobalGuards } from "./setup/setupGlobalGuards";
import { setupSidebarControls } from "./setup/setupSidebarControls";
import { setupSidebarResize } from "./setup/setupSidebarResize";

const dom = setupDom();
const notifications = setupNotifications();
const services = setupServices(dom, notifications, writeClipboardText);
const workspace = setupWorkspaceState(dom, services, notifications.notify);
services.fileViewer.setWorkspaceRootResolver(() => workspace.getWorkspaceRootPath());
const folderPicker = setupFolderPicker(workspace, notifications.notify);

const sidebarController = setupSidebarControls(dom);
setupSidebarResize(dom, sidebarController);
const { startupScreen } = setupStartupScreen(
  dom,
  services,
  workspace,
  notifications.notifier,
  folderPicker.selectAndOpenFolder,
);
setupBindings(dom, services, workspace, notifications.notifier, startupScreen);
setupKeyboardShortcuts(services);
setupDragAndDrop(dom, workspace, notifications.notify);
setupGlobalGuards(services);
