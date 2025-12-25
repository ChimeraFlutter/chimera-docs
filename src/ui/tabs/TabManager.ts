import type { FsEntry, ViewerState } from "../../core/types";
import { TabState } from "./tabState";
import { TabDom } from "./tabDom";
import { OverflowMenu } from "./overflowMenu";
import { calculateOverflow } from "./overflowCalculator";
import type { TabId, TabRecord } from "./types";
import { showConfirmDialog } from "../inputDialog";
import { invoke } from "@tauri-apps/api/core";

const IS_DEV = import.meta.env.DEV;

export class TabManager {
  private readonly state = new TabState();
  private readonly dom: TabDom;
  private readonly overflowMenu: OverflowMenu;
  private layoutQueued = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly onSelect: (tab: TabRecord) => void,
    private readonly onEmpty: () => void,
    private readonly onContextMenu?: (tab: TabRecord, event: MouseEvent) => void,
    private readonly overflowHost: HTMLElement | null = null,
  ) {
    this.dom = new TabDom({
      container,
      onActivate: (id) => this.activate(id),
      onClose: (id) => void this.close(id),
      onContextMenu: this.onContextMenu
        ? (id, event) => {
            const record = this.state.getRecord(id);
            if (record) {
              this.onContextMenu?.(record, event);
            }
          }
        : undefined,
    });

    this.overflowMenu = new OverflowMenu({
      host: overflowHost,
      onSelect: (id) => this.activate(id),
      onClose: (id) => void this.close(id),
      getRecord: (id) => this.state.getRecord(id),
    });

    this.setupResizeObserver();
  }

  upsert(entry: FsEntry, state: ViewerState) {
    const { record, isNew } = this.state.upsert(entry, state);
    this.dom.upsert(record);
    this.state.setActive(record.id);
    this.dom.setActive(record.id);
    this.onSelect(record);
    if (isNew) {
      this.scheduleLayout();
    } else {
      this.updateLayout();
    }
    return record;
  }

  activate(id: TabId) {
    const record = this.state.getRecord(id);
    if (!record) {
      return;
    }
    const previousActive = this.state.getActiveId();
    if (previousActive === id) {
      return;
    }
    this.state.setActive(id);
    this.dom.setActive(id);
    this.onSelect(record);
    this.updateLayout();
  }

  async close(id: TabId) {
    const record = this.state.getRecord(id);
    if (!record) {
      return;
    }
    if (record.dirty) {
      const confirmed = await showConfirmDialog(`文件 "${record.entry.name}" 尚未保存，确定要关闭吗？`);
      if (!confirmed) {
        return;
      }
    }

    const removal = this.state.remove(id);
    if (!removal) {
      return;
    }
    this.dom.remove(id);

    // 清理刚刚打开的临时日志文件（如果是临时文件）
    await this.cleanupJustOpenedTempLogFile(record.entry.path);

    const remaining = this.state.getOrder();
    if (remaining.length === 0) {
      this.onEmpty();
      this.scheduleLayout();
      return;
    }

    if (this.state.getActiveId() === null && removal.nextActive) {
      this.state.setActive(removal.nextActive);
      this.dom.setActive(removal.nextActive);
      const nextRecord = this.state.getRecord(removal.nextActive);
      if (nextRecord) {
        this.onSelect(nextRecord);
      }
    }

    this.scheduleLayout();
  }

  async closeOtherTabs(id: TabId) {
    const order = this.state.getOrder();
    const tabsToClose = order.filter((tabId) => tabId !== id);

    for (const tabId of tabsToClose) {
      await this.close(tabId);
    }
  }

  async closeAllTabs() {
    const order = this.state.getOrder();

    for (const tabId of order) {
      await this.close(tabId);
    }
  }

  async closeTabsToRight(id: TabId) {
    const order = this.state.getOrder();
    const targetIndex = order.indexOf(id);

    if (targetIndex === -1 || targetIndex === order.length - 1) {
      return;
    }

    const tabsToClose = order.slice(targetIndex + 1);

    for (const tabId of tabsToClose) {
      await this.close(tabId);
    }
  }

  async closeTabsToLeft(id: TabId) {
    const order = this.state.getOrder();
    const targetIndex = order.indexOf(id);

    if (targetIndex === -1 || targetIndex === 0) {
      return;
    }

    const tabsToClose = order.slice(0, targetIndex);

    for (const tabId of tabsToClose) {
      await this.close(tabId);
    }
  }

  get(id: TabId) {
    return this.state.getRecord(id);
  }

  getActive() {
    const activeId = this.state.getActiveId();
    return activeId ? this.state.getRecord(activeId) : null;
  }

  update(id: TabId, state: ViewerState) {
    const updated = this.state.updateState(id, state);
    if (!updated) {
      return;
    }
    this.dom.upsert(updated);
  }

  reset() {
    this.state.reset();
    this.dom.reset();
    this.overflowMenu.setHasOverflow(false);
    this.overflowMenu.setItems([], null);
  }

  markDirty(id: TabId, dirty: boolean) {
    this.state.markDirty(id, dirty);
    this.dom.setDirty(id, dirty);
    this.updateLayout();
  }

  isDirty(id: TabId) {
    return this.state.isDirty(id);
  }

  hasDirtyTabs() {
    return this.state.hasDirtyTabs();
  }

  getDirtyEntries() {
    return this.state.getDirtyEntries();
  }

  rename(oldId: TabId, entry: FsEntry) {
    const updated = this.state.rename(oldId, entry);
    if (!updated) {
      return null;
    }
    this.dom.rename(oldId, updated);
    const order = this.state.getOrder();
    const activeId = this.state.getActiveId();
    this.overflowMenu.setItems(order, activeId);
    if (activeId === updated.id) {
      this.onSelect(updated);
      this.dom.setActive(updated.id);
    }
    this.scheduleLayout();
    return updated;
  }

  private setupResizeObserver() {
    this.resizeObserver = new ResizeObserver(() => {
      this.scheduleLayout();
    });
    this.resizeObserver.observe(this.container);
    if (this.overflowHost) {
      this.resizeObserver.observe(this.overflowHost);
    }
    window.addEventListener("resize", this.handleWindowResize);
  }

  private handleWindowResize = () => {
    this.scheduleLayout();
  };

  private scheduleLayout() {
    if (this.layoutQueued) {
      return;
    }
    this.layoutQueued = true;
    window.requestAnimationFrame(() => {
      this.layoutQueued = false;
      this.updateLayout();
    });
  }

  private updateLayout() {
    if (!this.container.isConnected) {
      return;
    }

    const order = this.state.getOrder();
    if (order.length === 0) {
      this.container.dataset.hasOverflow = "false";
      this.overflowMenu.setHasOverflow(false);
      this.overflowMenu.setItems([], null);
      return;
    }

    const availableWidth = this.computeAvailableWidth();
    this.dom.showAll(order);
    const layoutInfo = this.dom.getLayoutInfo(order);
    const gap = this.computeGap();

    if (IS_DEV) {
      console.log("[标签溢出] 当前标签顺序:", order);
      console.log(
        "[标签溢出] 标签宽度信息:",
        layoutInfo.map((item) => ({ id: item.id, width: Math.round(item.width) })),
      );
      console.log("[标签溢出] 可用宽度:", Math.round(availableWidth), "gap:", gap);
    }

    const { visible, overflow } = calculateOverflow({
      tabs: layoutInfo,
      activeId: this.state.getActiveId(),
      availableWidth,
      gap,
    });

    const visibleSet = new Set(visible);
    for (const id of order) {
      this.dom.setVisibility(id, visibleSet.has(id));
    }

    this.container.dataset.hasOverflow = overflow.length > 0 ? "true" : "false";
    this.overflowMenu.setHasOverflow(overflow.length > 0);
    this.overflowMenu.setItems(overflow, this.state.getActiveId());

    if (IS_DEV) {
      console.log("[标签溢出] 可见标签:", visible);
      console.log("[标签溢出] 溢出标签:", overflow);
    }
  }

  private computeGap() {
    const styles = window.getComputedStyle(this.container);
    const gapValue = styles.columnGap || styles.gap || "0";
    const parsed = Number.parseFloat(gapValue);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private computeAvailableWidth() {
    const header = this.container.parentElement as HTMLElement | null;
    if (!header) {
      const viewportWidth = document.documentElement.clientWidth;
      const containerRect = this.container.getBoundingClientRect();
      const width = viewportWidth - containerRect.left;
      return width > 0 ? width : 0;
    }

    const headerStyles = window.getComputedStyle(header);
    const paddingLeft = Number.parseFloat(headerStyles.paddingLeft || "0");
    const paddingRight = Number.parseFloat(headerStyles.paddingRight || "0");
    const gapBetween = Number.parseFloat(headerStyles.columnGap || headerStyles.gap || "0");

    const headerRect = header.getBoundingClientRect();
    const containerRect = this.container.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;

    const headerRight = Math.min(headerRect.right, viewportWidth - paddingRight);
    const baseWidth = headerRight - containerRect.left;

    let actionsWidth = 0;
    if (this.overflowHost) {
      const hostRect = this.overflowHost.getBoundingClientRect();
      actionsWidth = hostRect.width;
    }

    const availableWidth = baseWidth - actionsWidth - gapBetween;
    this.applyContainerConstraints(availableWidth);

    if (IS_DEV) {
      console.log("[标签溢出] Header左:", Math.round(headerRect.left), "右:", Math.round(headerRect.right));
      console.log("[标签溢出] 视口宽度:", viewportWidth);
      console.log("[标签溢出] 容器左:", Math.round(containerRect.left));
      console.log("[标签溢出] 操作区宽度:", Math.round(actionsWidth));
      console.log("[标签溢出] Header padding:", { paddingLeft, paddingRight });
      console.log("[标签溢出] Header间距:", gapBetween);
      console.log("[标签溢出] 计算得到的可用宽度:", Math.round(availableWidth));
    }

    return availableWidth > 0 ? availableWidth : 0;
  }

  private applyContainerConstraints(width: number) {
    const clamped = Math.max(0, Math.floor(width));
    this.container.style.maxWidth = `${clamped}px`;
    this.container.style.flexBasis = `${clamped}px`;
    this.container.style.width = `${clamped}px`;

    if (IS_DEV) {
      console.log("[标签溢出] 限制标签容器宽度:", clamped);
    }
  }

  /**
   * 清理刚刚打开的临时日志文件
   *
   * 特别说明：
   * 此函数专门用于清理通过日志查看器右键菜单"在新标签页中打开（从此行开始）"
   * 功能刚刚创建并在当前标签页中打开的临时文件。
   *
   * 这些临时文件的特征：
   * - 位于 .xdoc/temp/ 目录下
   * - 文件名包含 "log_from_line_" 前缀
   * - 包含从用户选中行到日志文件末尾的内容
   * - 在对应的标签页关闭时自动清理，避免磁盘空间浪费
   *
   * 不会清理：
   * - 用户手动创建或打开的文件
   * - 其他非临时日志文件
   */
  private async cleanupJustOpenedTempLogFile(filePath: string) {
    try {
      // 检查是否是刚刚通过右键菜单"在新标签页中打开（从此行开始）"创建的临时日志文件
      const isTempLogFile = filePath.includes(".xdoc/temp/") && filePath.includes("log_from_line_");

      if (!isTempLogFile) {
        return;
      }

      // 调用 Rust 命令清理刚刚打开的临时文件
      await invoke("cleanup_temp_log_file", { tempPath: filePath });

      if (IS_DEV) {
        console.log("[TabManager] 已清理刚刚打开的临时日志文件:", filePath);
      }
    } catch (error) {
      // 清理失败不影响标签页关闭
      console.error("[TabManager] 清理刚刚打开的临时日志文件失败:", error);
    }
  }
}
