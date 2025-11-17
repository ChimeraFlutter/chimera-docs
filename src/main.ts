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
import { log } from "./core/services/logger";

const dom = setupDom();
const notifications = setupNotifications();
const services = setupServices(dom, notifications, writeClipboardText);
const workspace = setupWorkspaceState(dom, services, notifications.notify);
services.fileViewer.setLinkClickHandler((entry) => workspace.openFileEntry(entry));
services.fileViewer.setFolderLinkClickHandler(async (entry) => {
  const success = await services.explorer.revealInExplorer(entry.path);
  if (success) {
    notifications.notify(`已在资源管理器中显示：${entry.name}`);
  } else {
    notifications.notify(`无法在资源管理器中定位：${entry.name}`);
  }
});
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
setupKeyboardShortcuts(services, notifications.notifier);
setupDragAndDrop(dom, workspace, notifications.notify);
setupGlobalGuards(services);

// 初始化日志系统
log.info('Application', '应用启动完成', {
  version: '0.1.0',
  platform: navigator.platform,
  userAgent: navigator.userAgent
});

// 添加全局错误处理
window.addEventListener('error', (event) => {
  log.error('GlobalError', '未捕获的错误', {
    message: event.message,
    filename: event.filename,
    lineno: event.lineno,
    colno: event.colno,
    stack: event.error?.stack
  });
});

window.addEventListener('unhandledrejection', (event) => {
  log.error('GlobalError', '未处理的 Promise 拒绝', {
    reason: event.reason
  });
});

// 应用关闭时清理AI服务
window.addEventListener("beforeunload", async () => {
  try {
    await workspace.cleanup();
    log.info('Application', '工作区清理完成');
  } catch (error) {
    log.error('Application', '清理工作区时出错', error);
  }
});

// 处理页面可见性变化（用户切换标签页等）
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    // 页面隐藏时的处理逻辑
    log.info('Application', '页面已隐藏，保持AI服务运行');
  } else {
    // 页面重新可见时的处理逻辑
    log.info('Application', '页面重新可见');
  }
});
