# 样式拆分实施计划

## 目标
- 将当前的 `src/styles.css` 拆分为按职责划分的多个样式文件，保持外观与交互一致。
- 优化样式结构，便于后续维护与扩展。

## 前置准备
- 已在 `src/styles.css.bak` 生成备份，必要时可快速回滚。
- 新增的样式子文件计划存放于 `src/styles/` 目录下。

## 拆分步骤
1. **创建目录结构**：在 `src/` 下新建 `styles/` 目录，并预建以下文件：
   - `base.css`
   - `layout.css`
   - `activity-bar.css`
   - `sidebar.css`
   - `tabs.css`
   - `viewer.css`
   - `status-startup.css`
   - （可选）`forms-controls.css`
2. **迁移基础样式**：
   - 将 `:root` 变量、字体、`*` reset、`body` 与通用按钮样式移入 `base.css`。
   - 若有全局滚动条隐藏/通用工具类，也放入 `base.css`。
3. **迁移布局相关样式**：
   - `layout.css` 存放 `.app-root`、`.workspace`、主要 flex/grid 布局，以及与全局布局紧密相关的规则。
4. **迁移活动栏样式**：
   - `activity-bar.css` 包含 `.activity-bar`、`.activity-item` 以及相关状态。
5. **迁移侧边栏及资源树样式**：
   - `sidebar.css` 放置 `.sidebar*`、`.explorer-tree`、`.tree-node`、`.sidebar-sash` 等。
   - 保证像 `.sidebar.sidebar-hidden + .sidebar-sash` 这类关联选择器仍在同一文件内。
6. **迁移标签页与溢出菜单样式**：
   - `tabs.css` 负责 `.editor-header`、`.editor-tabs`、`.editor-tab` 以及溢出菜单、标签上下文菜单相关规则。
7. **迁移查看器区域样式**：
   - `viewer.css` 把 `viewer-*`、Markdown 查看、编辑器、Mermaid 与 SVG 相关的样式集中管理。
8. **迁移状态栏与启动页样式**：
   - `status-startup.css` 管理 `.status-bar`、`.startup-*` 等界面。
9. **（可选）抽离通用控件样式**：
   - 若按钮、切换等控件在多处使用，可放入 `forms-controls.css` 并在其他文件中复用。
10. **重新组织入口文件**：
    - 方案 A：在保留的 `src/styles.css` 中使用 `@import` 按顺序引入上述文件。
    - 方案 B：在应用入口（如 `src/main.ts`）中按顺序 `import "./styles/base.css";` 等。
    - 确认构建工具（Vite/PostCSS）对所选方式的支持。
11. **校验与整理**：
    - 全局检视是否存在重复或遗漏的选择器。
    - 重新运行构建或开发服务器，逐个界面确认样式无回归。

## 验证清单
- 侧边栏显隐与拖拽宽度正常。
- 标签页溢出、上下文菜单样式与交互保持一致。
- Markdown、SVG、Mermaid 等查看模式样式无差异。
- 启动页与状态栏布局正常。

## 回滚方案
- 如遇不可预期问题，可通过 `cp src/styles.css.bak src/styles.css` 快速恢复原始样式文件。
