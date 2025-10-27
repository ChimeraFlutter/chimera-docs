# Tab Manager 拆分方案

## 拆分目标
- 降低 `src/ui/tabManager.ts` 体量与复杂度，增强可维护性。
- 明确关注点：标签状态管理、DOM 操作、溢出菜单、上下文菜单等模块独立协作。
- 在不影响现有对外 API 的前提下，实现分层结构，便于单元测试与后续扩展。

## 模块划分
1. **`tabState.ts`** — 纯状态模型
   - 保存标签顺序、激活项、脏标记等。
   - 提供增删查改、激活切换等方法，不直接触碰 DOM。
2. **`tabDom.ts`** — 标签 DOM 构建与更新
   - 负责创建标签元素、更新类名、绑定事件。
   - 暴露 `createTabElement(entry)`、`updateDirtyClass(record)`、`applyActive(record)` 等函数。
3. **`tabOverflow.ts`** — 溢出与下拉菜单控制
   - 封装可见宽度计算、收纳逻辑、`overflowPanel` 渲染及交互。
   - 对外暴露 `layout(state, domRefs)` 接口，由 `TabManager` 协调调用。
4. **`tabContextMenu.ts`** — 保留现有独立类（已在文件底部），可迁移至单独文件。
5. **`TabManager` 主类 (`index.ts`)**
   - 聚合上述模块，维护依赖注入、事件路由、生命周期（`reset`、`scheduleLayout` 等）。
   - 负责监听窗口尺寸、键盘、鼠标事件，调用溢出模块处理布局。

## 目录结构建议

```
src/ui/tabs/
  TabManager.ts        # 主入口，导出 TabManager 类
  tabState.ts          # 状态管理
  tabDom.ts            # DOM 构建
  tabOverflow.ts       # 溢出处理
  tabContextMenu.ts    # 现有类迁移过来
  types.ts             # 公共类型定义（TabRecord、TabState 等）
```

## 重构步骤
1. **提炼类型**：将 `TabRecord`、`TabManagerOptions` 等类型移动到 `types.ts`。
2. **状态模块化**：抽离纯数据逻辑至 `tabState.ts`，并在原文件使用新模块。
3. **DOM 构建重用**：把创建标签、绑定事件的代码迁移到 `tabDom.ts`，返回 `{element, cleanup}`。
4. **溢出模块**：把 `relayout`、`updateOverflowControls`、`updateOverflowMenuContent` 等拆到 `tabOverflow.ts`，提供统一接口（如 `relayout(state, view)`）。
5. **上下文菜单迁移**：将 `TabContextMenu` 类移动到专文件，调整导入路径。
6. **主类收敛**：在新的 `TabManager.ts` 中仅保留协调逻辑与公共 API，对外接口不变。
7. **测试与验证**：逐步迁移后，每次运行 `npm run build` / 手动验证，确保各功能完好。

## 注意事项
- 保持现有公共类型与 `setupServices.ts` 等调用者的 API 不变，避免大规模连锁改动。
- 溢出模块需支持现有的活动标签优先展示、倒三角菜单、窗口缩放与侧边栏拖拽协同。
- 在拆分过程中保留必要的事件解绑、`ResizeObserver` 管理，防止内存泄漏。

## 后续可选优化
- 引入单元测试（如针对 `tabState`）以锁定行为。
- 将溢出菜单改造成更通用的 `Sash/Overflow` 组件，进一步复用。
