import type { DomRefs } from "../ui/domRefs";

export type SidebarView = "explorer" | "search";

export interface SidebarController {
  show(options?: { view?: SidebarView }): void;
  hide(): void;
  toggle(view: SidebarView): void;
  isVisible(): boolean;
  getActiveView(): SidebarView;
  onVisibilityChange(listener: (visible: boolean) => void): () => void;
}

const STORAGE_VISIBLE_KEY = "xdoc:layout:sidebar:visible";
const STORAGE_VIEW_KEY = "xdoc:layout:sidebar:view";

function loadInitialVisibility(): boolean {
  if (typeof window === "undefined" || !window.localStorage) {
    return true;
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_VISIBLE_KEY);
    if (stored === "0") {
      return false;
    }
    if (stored === "1") {
      return true;
    }
  } catch (error) {
    console.warn("读取侧边栏可见性失败", error);
  }
  return true;
}

function loadInitialView(): SidebarView {
  if (typeof window === "undefined" || !window.localStorage) {
    return "explorer";
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_VIEW_KEY);
    if (stored === "search") {
      return "search";
    }
  } catch (error) {
    console.warn("读取侧边栏视图失败", error);
  }
  return "explorer";
}

function persistVisibility(visible: boolean) {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_VISIBLE_KEY, visible ? "1" : "0");
  } catch (error) {
    console.warn("保存侧边栏可见性失败", error);
  }
}

function persistView(view: SidebarView) {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_VIEW_KEY, view);
  } catch (error) {
    console.warn("保存侧边栏视图失败", error);
  }
}

export function setupSidebarControls(dom: DomRefs): SidebarController {
  const explorerButton = dom.activityExplorerButton;
  const searchButton = dom.activitySearchButton;
  const sidebar = dom.sidebar;
  const sidebarTitle = dom.sidebarTitle;
  const explorerPane = dom.sidebarExplorerPane;
  const searchPane = dom.sidebarSearchPane;
  const openFolderButton = dom.openFolderBtn;
  const sidebarSash = dom.sidebarSash;
  const workspaceRoot = dom.workspaceRoot;

  let visible = loadInitialVisibility();
  let activeView: SidebarView = loadInitialView();
  const visibilityListeners = new Set<(value: boolean) => void>();

  const applyState = () => {
    const showExplorer = visible && activeView === "explorer";
    const showSearch = visible && activeView === "search";

    sidebar.classList.toggle("sidebar-hidden", !visible);
    sidebarTitle.textContent = activeView === "search" ? "搜索" : "资源管理器";

    explorerPane.toggleAttribute("hidden", !showExplorer);
    explorerPane.setAttribute("aria-hidden", (!showExplorer).toString());
    searchPane.toggleAttribute("hidden", !showSearch);
    searchPane.setAttribute("aria-hidden", (!showSearch).toString());

    if (openFolderButton) {
      openFolderButton.toggleAttribute("hidden", !showExplorer);
      openFolderButton.setAttribute("aria-hidden", (!showExplorer).toString());
    }

    explorerButton.classList.toggle("is-active", showExplorer);
    explorerButton.setAttribute("aria-pressed", showExplorer ? "true" : "false");
    searchButton.classList.toggle("is-active", showSearch);
    searchButton.setAttribute("aria-pressed", showSearch ? "true" : "false");

    if (visible) {
      sidebar.removeAttribute("aria-hidden");
      sidebarSash.removeAttribute("hidden");
      sidebarSash.setAttribute("aria-hidden", "false");
    } else {
      sidebar.setAttribute("aria-hidden", "true");
      sidebarSash.setAttribute("hidden", "");
      sidebarSash.setAttribute("aria-hidden", "true");
    }

    workspaceRoot.classList.toggle("workspace-sidebar-hidden", !visible);

    for (const listener of visibilityListeners) {
      try {
        listener(visible);
      } catch (error) {
        console.error("侧边栏可见性监听器执行失败", error);
      }
    }
  };

  const ensureVisible = () => {
    if (visible) {
      return;
    }
    visible = true;
    persistVisibility(visible);
  };

  const hide = () => {
    if (!visible) {
      return;
    }
    visible = false;
    persistVisibility(visible);
    applyState();
  };

  const setView = (view: SidebarView) => {
    if (activeView === view) {
      return;
    }
    activeView = view;
    persistView(activeView);
  };

  const show = (options?: { view?: SidebarView }) => {
    if (options?.view) {
      setView(options.view);
    }
    ensureVisible();
    applyState();
  };

  const toggle = (view: SidebarView) => {
    const sameView = activeView === view;
    if (visible && sameView) {
      hide();
      return;
    }
    if (!sameView) {
      setView(view);
    }
    ensureVisible();
    applyState();
  };

  explorerButton.addEventListener("click", () => {
    toggle("explorer");
  });

  searchButton.addEventListener("click", () => {
    toggle("search");
  });

  applyState();

  return {
    show,
    hide,
    toggle,
    isVisible: () => visible,
    getActiveView: () => activeView,
    onVisibilityChange: (listener: (value: boolean) => void) => {
      visibilityListeners.add(listener);
      return () => {
        visibilityListeners.delete(listener);
      };
    },
  };
}
