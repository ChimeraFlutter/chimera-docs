export interface DomRefs {
  workspaceRoot: HTMLElement;
  activityBar: HTMLElement;
  activityExplorerButton: HTMLButtonElement;
  activitySearchButton: HTMLButtonElement;
  sidebar: HTMLElement;
  sidebarTitle: HTMLElement;
  sidebarExplorerPane: HTMLElement;
  sidebarSearchPane: HTMLElement;
  sidebarSash: HTMLElement;
  openFolderBtn: HTMLButtonElement | null;
  refreshSidebarBtn: HTMLButtonElement | null;
  refreshButton: HTMLButtonElement | null;
  revealFileBtn: HTMLButtonElement | null;
  currentFileLabel: HTMLElement | null;
  explorerTree: HTMLElement;
  markdownPane: HTMLElement;
  bilingualPane: HTMLElement;
  svgPane: HTMLElement;
  emptyState: HTMLElement;
  svgContainer: HTMLElement;
  svgCanvas: HTMLElement;
  editorTabsContainer: HTMLElement;
  statusFileEl: HTMLElement;
  statusInfoEl: HTMLElement;
  statusZoomEl: HTMLElement;
  dropOverlay: HTMLElement;
  viewerArea: HTMLElement;
  viewerTools: HTMLElement;
  markdownEditorPane: HTMLElement;
  markdownEditor: HTMLTextAreaElement;
  markdownModeToggle: HTMLElement;
  markdownModeButtons: NodeListOf<HTMLButtonElement>;
  saveFileButton: HTMLButtonElement;
  editorActions: HTMLElement;
  startupScreenEl: HTMLElement;
  startupOpenButton: HTMLButtonElement;
  startupHistoryList: HTMLElement;
  startupHistoryEmpty: HTMLElement;
}

export function resolveDomRefs(doc = document): DomRefs {
  const refs = {
    workspaceRoot: doc.getElementById("workspace-root"),
    activityBar: doc.getElementById("activity-bar"),
    activityExplorerButton: doc.getElementById("activity-explorer-btn") as HTMLButtonElement | null,
    activitySearchButton: doc.getElementById("activity-search-btn") as HTMLButtonElement | null,
    sidebar: doc.getElementById("sidebar"),
    sidebarTitle: doc.getElementById("sidebar-title"),
    sidebarExplorerPane: doc.getElementById("sidebar-explorer-pane"),
    sidebarSearchPane: doc.getElementById("sidebar-search-pane"),
    sidebarSash: doc.getElementById("sidebar-sash"),
    openFolderBtn: doc.getElementById("open-folder-btn") as HTMLButtonElement | null,
    refreshSidebarBtn: doc.getElementById("refresh-sidebar-btn") as HTMLButtonElement | null,
    refreshButton: doc.getElementById("refresh-file-btn") as HTMLButtonElement | null,
    revealFileBtn: doc.getElementById("reveal-file-btn") as HTMLButtonElement | null,
    currentFileLabel: doc.getElementById("current-file-label"),
    explorerTree: doc.getElementById("explorer-tree"),
    markdownPane: doc.getElementById("markdown-viewer"),
    bilingualPane: doc.getElementById("bilingual-pane"),
    svgPane: doc.getElementById("svg-viewer"),
    emptyState: doc.getElementById("empty-state"),
    svgContainer: doc.querySelector("#svg-viewer .svg-container"),
    svgCanvas: doc.querySelector("#svg-viewer .svg-canvas"),
    editorTabsContainer: doc.getElementById("editor-tabs"),
    statusFileEl: doc.getElementById("status-file"),
    statusInfoEl: doc.getElementById("status-info"),
    statusZoomEl: doc.getElementById("status-zoom"),
    dropOverlay: doc.getElementById("drop-overlay"),
    viewerArea: doc.getElementById("viewer-area"),
    viewerTools: doc.getElementById("viewer-tools"),
    markdownEditorPane: doc.getElementById("markdown-editor-pane"),
    markdownEditor: doc.getElementById("markdown-editor") as HTMLTextAreaElement | null,
    markdownModeToggle: doc.getElementById("markdown-mode-toggle"),
    markdownModeButtons: doc
      .getElementById("markdown-mode-toggle")
      ?.querySelectorAll<HTMLButtonElement>("[data-markdown-mode]") ?? (null as any),
    saveFileButton: doc.getElementById("save-file-btn") as HTMLButtonElement | null,
    editorActions: doc.querySelector(".editor-actions") as HTMLElement | null,
    startupScreenEl: doc.getElementById("startup-screen"),
    startupOpenButton: doc.getElementById("startup-open-folder-btn") as HTMLButtonElement | null,
    startupHistoryList: doc.getElementById("startup-history-list"),
    startupHistoryEmpty: doc.getElementById("startup-history-empty"),
  };

  const missing = Object.entries(refs)
    .filter(([key, value]) => {
      if (key === "openFolderBtn" || key === "refreshButton" || key === "refreshSidebarBtn" || key === "revealFileBtn" || key === "currentFileLabel") {
        return false;
      }
      if (key === "markdownEditor" || key === "saveFileButton" || key === "editorActions" || key === "startupOpenButton") {
        return value == null;
      }
      if (key === "markdownModeButtons") {
        return !(value && (value as NodeListOf<HTMLButtonElement>).length >= 2);
      }
      return value == null;
    })
    .map(([key]) => key);

  if (missing.length > 0) {
    throw new Error(`关键界面元素缺失: ${missing.join(", ")}`);
  }

  return refs as DomRefs;
}
