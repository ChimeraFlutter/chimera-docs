import { bindCopyablePath } from "../ui/bindCopyablePath";
import type { DomRefs } from "../ui/domRefs";
import type { Services } from "./setupServices";
import type { WorkspaceState } from "./setupWorkspaceState";
import type { Notification } from "../ui/notification";
import type { StartupScreen } from "../ui/startupScreen";
import { writeClipboardText } from "../core/services/clipboard";
import { showConfirmDialog } from "../ui/inputDialog";

export function setupBindings(
  dom: DomRefs,
  services: Services,
  workspace: WorkspaceState,
  notifier: Notification,
  startupScreen: StartupScreen,
) {
  if (dom.openFolderBtn) {
    dom.openFolderBtn.addEventListener("click", () => {
      startupScreen.show();
      void startupScreen.refreshHistory();
    });
  }

  if (dom.refreshSidebarBtn) {
    dom.refreshSidebarBtn.addEventListener("click", async () => {
      await services.explorer.refreshWorkspace();
      notifier.show("文件树已刷新");
    });
  }

  if (dom.refreshButton) {
    dom.refreshButton.disabled = true;
    dom.refreshButton.addEventListener("click", async () => {
      if (dom.refreshButton?.disabled) return;
      const active = services.tabManager.getActive();
      if (!active) return;
      if (services.tabManager.isDirty(active.entry.path)) {
        const confirmed = await showConfirmDialog(
          `文件 "${active.entry.name}" 存在未保存的更改。重新加载将放弃这些更改，确定继续吗？`,
        );
        if (!confirmed) {
          return;
        }
      }
      const state = await services.fileViewer.reload();
      if (state) {
        services.tabManager.update(active.entry.path, state);
      }
    });
  }

  if (dom.revealFileBtn) {
    dom.revealFileBtn.disabled = true;
    dom.revealFileBtn.addEventListener("click", async () => {
      if (dom.revealFileBtn?.disabled) return;
      const active = services.tabManager.getActive();
      if (!active) return;

      const success = await services.explorer.revealInExplorer(active.entry.path);
      if (success) {
        notifier.show(`已定位到：${active.entry.name}`);
      } else {
        notifier.show(`无法在资源管理器中定位：${active.entry.name}`);
      }
    });
  }

  bindCopyablePath(
    dom.currentFileLabel,
    () => services.fileViewer.entry?.path ?? null,
    notifier,
    {
      success: "已复制文件路径",
      empty: "暂无可复制的文件路径",
      hint: "点击复制文件路径",
    },
    writeClipboardText,
  );

  bindCopyablePath(
    dom.statusFileEl,
    () => services.fileViewer.entry?.path ?? null,
    notifier,
    {
      success: "已复制文件路径",
      empty: "尚未打开文件，无法复制路径",
      hint: "点击复制文件路径",
    },
    writeClipboardText,
  );

  workspace.registerOnWorkspaceOpened(() => {
    if (dom.refreshButton) {
      dom.refreshButton.disabled = true;
    }
    if (dom.revealFileBtn) {
      dom.revealFileBtn.disabled = true;
    }
  });
}
