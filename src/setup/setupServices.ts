import type { DomRefs } from "../ui/domRefs";
import type { Notifications } from "./setupNotifications";
import { HistoryStore } from "../core/services/historyStore";
import { ExplorerStateStore } from "../core/services/explorerStateStore";
import { StatusBar } from "../ui/statusBar";
import { SvgViewport } from "../ui/svgViewport";
import { MermaidRenderer } from "../ui/mermaidRenderer";
import { FileViewer } from "../ui/fileViewer";
import { TabManager } from "../ui/tabs/TabManager";
import { TabContextMenu } from "../ui/tabs/tabContextMenu";
import { Explorer } from "../explorer/index";
import type { FsEntry, ViewerState } from "../core/types";

export interface Services {
  historyStore: HistoryStore;
  explorerStateStore: ExplorerStateStore;
  statusBar: StatusBar;
  svgViewport: SvgViewport;
  mermaidRenderer: MermaidRenderer;
  fileViewer: FileViewer;
  tabManager: TabManager;
  tabContextMenu: TabContextMenu;
  explorer: Explorer;
}

export function setupServices(
  dom: DomRefs,
  { notifier, notify }: Notifications,
  copyToClipboard: (value: string) => Promise<void>,
): Services {
  const historyStore = new HistoryStore(notify);
  const explorerStateStore = new ExplorerStateStore();
  const statusBar = new StatusBar(dom.statusFileEl, dom.statusInfoEl, dom.statusZoomEl);
  const svgViewport = new SvgViewport(dom.svgContainer, dom.svgCanvas, (scale) => {
    statusBar.setZoom(`${Math.round(scale * 100)}%`);
  });

  // 先创建 tabManager 占位符
  let tabManager: TabManager;

  // 创建 mermaidRenderer，先不传入 tabManager
  const mermaidRenderer = new MermaidRenderer(notifier);

  const fileViewerDeps = {
    viewerArea: dom.viewerArea,
    editorPane: dom.markdownEditorPane,
    editor: dom.markdownEditor,
    viewerTools: dom.viewerTools,
    modeButtons: dom.markdownModeButtons,
    saveButton: dom.saveFileButton,
    onDirtyChange: (entry: FsEntry, dirty: boolean) => {
      tabManager?.markDirty(entry.path, dirty);
    },
    onStateChange: (entry: FsEntry, state: ViewerState) => {
      tabManager?.update(entry.path, state);
    },
  };

  const fileViewer = new FileViewer(
    dom.markdownPane,
    dom.bilingualPane,
    dom.svgPane,
    dom.emptyState,
    svgViewport,
    statusBar,
    dom.currentFileLabel,
    fileViewerDeps,
    notifier,
    mermaidRenderer,
  );

  // 先创建占位符
  let tabContextMenu: TabContextMenu;

  tabManager = new TabManager(
    dom.editorTabsContainer,
    (tab) => {
      fileViewer.renderFromCache(tab.entry, tab, { dirty: tab.dirty });
      dom.refreshButton && (dom.refreshButton.disabled = false);
      dom.revealFileBtn && (dom.revealFileBtn.disabled = false);
    },
    () => {
      fileViewer.reset();
      dom.refreshButton && (dom.refreshButton.disabled = true);
      dom.revealFileBtn && (dom.revealFileBtn.disabled = true);
    },
    (tab, event) => {
      tabContextMenu.open(tab, event);
    },
    dom.editorActions,
  );

  // 现在创建 tabContextMenu，传入 tabManager
  tabContextMenu = new TabContextMenu(
    notify,
    copyToClipboard,
    () => null,
    tabManager,
  );

  // 将 tabManager 设置到 mermaidRenderer 中
  mermaidRenderer.setTabManager(tabManager);

  const explorer = new Explorer(
    dom.explorerTree,
    () => {},
    notify,
    {
      copyToClipboard,
      tabManager,
      fileViewer,
    },
    explorerStateStore, // 注入 explorerStateStore
  );

  return {
    historyStore,
    explorerStateStore,
    statusBar,
    svgViewport,
    mermaidRenderer,
    fileViewer,
    tabManager,
    tabContextMenu,
    explorer,
  };
}
