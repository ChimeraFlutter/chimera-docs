import type { TabId, TabLayoutInfo, OverflowResult } from "./types";

const IS_DEV = import.meta.env.DEV;

interface CalculateOptions {
  tabs: TabLayoutInfo[];
  activeId: TabId | null;
  availableWidth: number;
  gap: number;
  tolerance?: number;
}

export function calculateOverflow({
  tabs,
  activeId,
  availableWidth,
  gap,
  tolerance = 0.5,
}: CalculateOptions): OverflowResult {
  const widths = new Map<TabId, number>();
  tabs.forEach((tab) => widths.set(tab.id, tab.width));

  const visible: TabId[] = [];
  let usedWidth = 0;

  for (const tab of tabs) {
    const width = widths.get(tab.id) ?? 0;
    let gapToApply = visible.length > 0 ? gap : 0;
    const fits = usedWidth + gapToApply + width <= availableWidth + tolerance;

    if (fits) {
      usedWidth += gapToApply + width;
      visible.push(tab.id);
      continue;
    }

    if (tab.id === activeId) {
      const removed: TabId[] = [];
      while (visible.length > 0 && usedWidth + gapToApply + width > availableWidth + tolerance) {
        const lastId = visible[visible.length - 1];
        if (!lastId) {
          break;
        }
        const lastWidth = widths.get(lastId) ?? 0;
        visible.pop();
        removed.push(lastId);
        usedWidth -= lastWidth;
        if (visible.length > 0) {
          usedWidth -= gap;
        }
        gapToApply = visible.length > 0 ? gap : 0;
      }

      if (usedWidth + gapToApply + width <= availableWidth + tolerance) {
        usedWidth += gapToApply + width;
        visible.push(tab.id);
        continue;
      }

      // 恢复之前移除的标签顺序
      for (let i = removed.length - 1; i >= 0; i -= 1) {
        const id = removed[i];
        const restoreGap = visible.length > 0 ? gap : 0;
        const w = widths.get(id) ?? 0;
        usedWidth += restoreGap + w;
        visible.push(id);
      }
    }
  }

  const visibleSet = new Set(visible);
  const overflow = tabs
    .map((tab) => tab.id)
    .filter((id) => !visibleSet.has(id));

  if (IS_DEV) {
    console.log("[标签溢出] 计算结果 — 可见:", visible, "溢出:", overflow);
    console.log("[标签溢出] 参与计算的宽度:", {
      availableWidth: Math.round(availableWidth),
      gap,
      tabs: tabs.map((tab) => ({ id: tab.id, width: Math.round(tab.width) })),
    });
  }

  return { visible, overflow };
}
