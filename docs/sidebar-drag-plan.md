# 侧边栏拖拽调整方案

## 目标
- 在不破坏现有布局的前提下，为侧边栏加入 VSCode 样式的可拖拽宽度调节与折叠行为。
- 保留 Activity Bar 点击展开/收起的逻辑，与拖拽行为互不冲突。
- 实现宽度、折叠状态的持久化存储，并在应用启动时恢复。
- 确保侧边栏在内容溢出时具备纵向与横向滚动条，且仅在需要时出现。

## 现状梳理
- `index.html`：`#workspace-root` 下包含 `#activity-bar`、`#sidebar`、`<main class="editor-region">`。
- `src/styles.css`：当前通过 flex 布局固定侧边栏宽度（CSS 变量 `--sidebar-width`）。
- `setupSidebarControls.ts`：管理 Activity Bar 点击逻辑、侧边栏显隐与 `localStorage` 持久化。

## 调整策略
1. **布局改造**
   - 在 `#workspace-root` 中，新增一个窄的 `div`（命名为 `#sidebar-sash`）位于侧边栏与编辑区之间，充当拖拽手柄。
   - `workspace` 保持 `display:flex`；活动栏 `flex-shrink:0`，侧边栏与编辑区继续占左右空间。
   - 侧边栏设置 `min-width`、`max-width`（如 180px～600px），并确保 `overflow: auto;`，允许必要时出现滚动条。

2. **样式要点**
   - `#sidebar-sash` 设置视觉宽度 4px，使用伪元素扩充命中热区（左右各 4px）。
   - 拖拽中为 `body` 添加 `.dragging` 类，禁用文本选择，并维持 `cursor: col-resize`。
   - 在侧边栏隐藏时，同时隐藏 `#sidebar-sash`，避免冗余占位。

3. **事件逻辑**
   - 在新建的 `setupSidebarResize.ts` 中，注册 `pointerdown`/`pointermove`/`pointerup` 事件：
     1. `pointerdown`：记录起始位置与宽度，调用 `setPointerCapture`，并在必要时解除隐藏状态。
     2. `pointermove`：计算 `deltaX`，得到 `newWidth = clamp(startWidth + deltaX, MIN, MAX)`；若小于“折叠阈值”（如 120px）则触发折叠。
     3. `pointerup`：释放 `pointer capture`，移除 `.dragging`。
   - 使用 `requestAnimationFrame` 包裹宽度变更，可避免高频重绘。
   - 支持 `dblclick` 在 sash 上重置为默认宽度（280px）或恢复到上次非折叠宽度。
   - 侧边栏折叠/展开逻辑复用 `setupSidebarControls` 中的状态管理，确保两处入口更新一致。

4. **状态同步与持久化**
   - 拖拽成功更新宽度时，调用 `persistView` 之外新增的 `persistSidebarWidth(width)`；值写入 `localStorage`（键名如 `xdoc:layout:sidebar:width`）。
   - 若触发折叠，则调用已有的可见性持久化逻辑；展开时读取最新宽度或默认值。
   - `setupSidebarControls` 在初始化时增加对宽度的读取与设置，防止两个模块各自为政。

5. **键盘与无障碍（可选扩展）**
   - 为 `#sidebar-sash` 添加 `tabindex="0"` 与 `role="separator"`，并监听左右箭头键以每次增减固定像素（默认 8px，`Shift` 时 20px）。
   - `Enter` 键可用于折叠/展开切换。

6. **样式调整**
   - 在侧边栏主体加上 `overflow: auto;`，配合 `scrollbar-gutter` 或 `padding`，保证出现滚动条时不挤压内容。
   - 横向滚动条默认隐藏，使用 `overflow: auto;` 即可在需要时出现。

## 预期实现步骤
1. 修改 `index.html`：
   - 在侧边栏与 `main` 之间插入 `#sidebar-sash` 元素。
2. 更新 `domRefs`：
   - 暴露 `sidebarSash`、`workspaceRoot` 等引用，供新脚本读取。
3. 新增 `setupSidebarResize.ts`：
   - 实现拖拽逻辑、持久化接口、折叠/展开协作。
4. 调整 `setupSidebarControls.ts`：
   - 暴露当前宽度设置函数或提供事件回调，支持外部同步；初始化时读取宽度。
5. 更新样式表：
   - 定义 `#sidebar-sash` 的基础样式与 `.dragging` 行为；为侧边栏启用 `overflow`。
6. 手动验证：
   - 拖拽扩大/缩小宽度；折叠与展开；与 Activity Bar 的点击互操作；刷新后恢复宽度与可见状态。
   - 检查侧边栏内容超出时滚动条显示情况；在缩放窗口时确保布局稳定。

## 未决问题与后续扩展
- 是否需要在活动栏保留折叠时的视觉提示（例如点亮图标）？
- 是否需要支持双击 Activity Bar 入口直接最大化/最小化？
- 若未来支持右侧侧边栏，需要在逻辑中抽象方位，当前实现先默认左侧即可。
