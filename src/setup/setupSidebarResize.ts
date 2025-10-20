import type { DomRefs } from "../ui/domRefs";
import type { SidebarController } from "./setupSidebarControls";

const STORAGE_WIDTH_KEY = "xdoc:layout:sidebar:width";
const DEFAULT_WIDTH = 280;
const MIN_WIDTH = 180;
const MAX_WIDTH = 600;
const COLLAPSE_THRESHOLD = 120;

function clampWidth(width: number) {
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width));
}

function loadStoredWidth() {
  if (typeof window === "undefined" || !window.localStorage) {
    return DEFAULT_WIDTH;
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_WIDTH_KEY);
    if (!stored) {
      return DEFAULT_WIDTH;
    }
    const parsed = Number(stored);
    if (Number.isFinite(parsed) && parsed > 0) {
      return clampWidth(parsed);
    }
  } catch (error) {
    console.warn("读取侧边栏宽度失败", error);
  }
  return DEFAULT_WIDTH;
}

function persistWidth(width: number) {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_WIDTH_KEY, String(Math.round(width)));
  } catch (error) {
    console.warn("保存侧边栏宽度失败", error);
  }
}

export function setupSidebarResize(dom: DomRefs, controller: SidebarController) {
  const sidebar = dom.sidebar;
  const sash = dom.sidebarSash;

  let lastExpandedWidth = loadStoredWidth();
  let dragging = false;
  let pointerId: number | null = null;
  let startX = 0;
  let startWidth = lastExpandedWidth;
  let pendingPersistWidth: number | null = null;

  const updateAriaValues = (width: number) => {
    sash.setAttribute("aria-valuemin", String(MIN_WIDTH));
    sash.setAttribute("aria-valuemax", String(MAX_WIDTH));
    sash.setAttribute("aria-valuenow", String(Math.round(width)));
  };

  const applyWidth = (width: number, { persist = false }: { persist?: boolean } = {}) => {
    const clamped = clampWidth(width);
    lastExpandedWidth = clamped;
    sidebar.style.setProperty("--sidebar-width", `${clamped}px`);
    updateAriaValues(clamped);
    if (persist) {
      persistWidth(clamped);
      pendingPersistWidth = null;
    } else {
      pendingPersistWidth = clamped;
    }
  };

  const ensureWidthApplied = () => {
    applyWidth(lastExpandedWidth, { persist: false });
  };

  const finishDrag = () => {
    if (!dragging) {
      return;
    }
    dragging = false;
    if (pointerId !== null) {
      try {
        sash.releasePointerCapture(pointerId);
      } catch (error) {
        console.warn("释放指针捕获失败", error);
      }
    }
    pointerId = null;
    sash.classList.remove("is-dragging");
    document.body.classList.remove("dragging");
    if (pendingPersistWidth !== null) {
      persistWidth(pendingPersistWidth);
      pendingPersistWidth = null;
    }
  };

  const collapseSidebar = () => {
    if (pendingPersistWidth !== null) {
      persistWidth(pendingPersistWidth);
      pendingPersistWidth = null;
    }
    controller.hide();
    finishDrag();
  };

  const handlePointerDown = (event: PointerEvent) => {
    if (event.button !== 0) {
      return;
    }
    if (!controller.isVisible()) {
      controller.show();
      ensureWidthApplied();
    }
    dragging = true;
    pointerId = event.pointerId;
    startX = event.clientX;
    startWidth = sidebar.getBoundingClientRect().width;
    sash.classList.add("is-dragging");
    document.body.classList.add("dragging");
    sash.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (!dragging || pointerId === null) {
      return;
    }
    const deltaX = event.clientX - startX;
    const nextWidth = startWidth + deltaX;

    if (nextWidth <= COLLAPSE_THRESHOLD) {
      collapseSidebar();
      return;
    }

    applyWidth(nextWidth, { persist: false });
  };

  const handlePointerUp = () => {
    finishDrag();
  };

  const handlePointerCancel = () => {
    finishDrag();
  };

  const adjustWidth = (delta: number) => {
    if (!controller.isVisible()) {
      controller.show();
      ensureWidthApplied();
    }
    const currentWidth = controller.isVisible() ? sidebar.getBoundingClientRect().width : lastExpandedWidth;
    const nextWidth = currentWidth + delta;
    if (nextWidth <= COLLAPSE_THRESHOLD) {
      collapseSidebar();
      return;
    }
    applyWidth(nextWidth, { persist: true });
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 20 : 8;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      adjustWidth(-step);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      adjustWidth(step);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (controller.isVisible()) {
        collapseSidebar();
      } else {
        controller.show();
        applyWidth(lastExpandedWidth, { persist: false });
      }
    }
  };

  const handleDoubleClick = () => {
    if (!controller.isVisible()) {
      controller.show();
    }
    applyWidth(DEFAULT_WIDTH, { persist: true });
  };

  sash.addEventListener("pointerdown", handlePointerDown);
  window.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", handlePointerUp);
  window.addEventListener("pointercancel", handlePointerCancel);
  sash.addEventListener("keydown", handleKeyDown);
  sash.addEventListener("dblclick", handleDoubleClick);

  controller.onVisibilityChange((isVisible) => {
    if (isVisible) {
      ensureWidthApplied();
    }
  });

  ensureWidthApplied();
}
