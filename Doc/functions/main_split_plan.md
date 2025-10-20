# main.ts 拆分与备份方案（草案）

## 目标
将当前超 3000 行的 `src/main.ts` 拆分为若干责任明确的模块，同时保留清晰的启动流程与类型定义，降低后续维护门槛。

## 备份策略
在动手拆分代码前，先将当前版本的核心文件完整备份至 `Doc/backups`：

1. 新建目录 `Doc/backups`（若已存在则跳过）。
2. 将 `src/main.ts` 原样复制为 `Doc/backups/main.ts.2025-10-19.ts`.
3. 同时记录一份说明文件 `Doc/backups/README.md`，写明备份时间、提交哈希和拆分原因。

> 说明：拆分期间如需多次迭代，可在该目录追加时间戳后缀的备份，保持原始文件随时可恢复。

## 拆分模块建议
拆分遵循 “功能域 + UI 层 + 服务层” 三层思路，尽量保持现有逻辑不变，仅是模块化搬运。

### 1. 核心类型与常量
- **文件**：`src/core/types.ts`
- **内容**：`FsEntry`、`EntryKind`、`ViewerState` 等通用类型、枚举及与路径处理相关的纯函数（如 `extractName`、`normalizePathForComparison`）。
- **作用**：被后续 explorer、viewer 等模块共享。

### 2. 通用工具/服务层
- **文件**：`src/core/services/historyStore.ts`
  - 提供 `HistoryStore` 类与 `HistoryRecord` 类型。
  - 导出 `createHistoryStore(notifier: Notification)` 等工厂函数。
- **文件**：`src/core/services/workspace.ts`
  - 包含 `openWorkspace()`、`getRelativePathFromWorkspace()` 等涉及工作区状态的工具函数。
- **文件**：`src/core/services/clipboard.ts`
  - 负责 `writeClipboardText()` 及复制相关方法。

### 3. UI 组件/控制器
- **文件**：`src/ui/startupScreen.ts`
  - 封装 `StartupScreen` 类，实现初始化、历史列表渲染、拖拽拦截等。
  - 通过依赖注入接收 `HistoryStore`、通知方法等。
- **文件**：`src/ui/notification.ts`
  - 提供 `Notification` 类。
- **文件**：`src/ui/statusBar.ts`
  - 提供 `StatusBar` 类。
- **文件**：`src/ui/svgViewport.ts`
  - 当前 `SvgViewport` 全部迁移至独立文件。
- **文件**：`src/ui/fileViewer.ts`
  - 封装文件预览/编辑逻辑（Markdown/SVG 切换）。
- **文件**：`src/ui/tabManager.ts`
  - 包含 `TabManager` 与 `TabContextMenu` 相关逻辑。
- **文件**：`src/ui/nativeFileDrop.ts`
  - 负责拖拽处理。

### 4. 探索器模块
- **文件**：`src/explorer/index.ts`
  - 提供 `Explorer` 类（树形目录），以及相关辅助函数。
  - 依赖 `read_directory` / `path_info` 的 invoke 调用。

### 5. 入口文件
- **文件**：保留 `src/main.ts`
  - 责任缩减为：加载 DOM 元素、组装各模块、绑定事件与生命周期、处理顶级键盘监听。
  - 从各子模块导入类/函数，完成初始化顺序：
    1. 构建 `Notification`、`HistoryStore`、`StartupScreen`。
    2. 初始化 `StatusBar`、`TabManager`、`FileViewer`、`Explorer`。
    3. 绑定 `openWorkspace()`、`pick_folder` 流程与拖拽入口。

## 迁移顺序建议
1. **备份**：执行前述备份步骤。
2. **抽出纯 UI/工具模块**：
   - 先迁移 `Notification`、`StatusBar` 等无外部依赖的类。
3. **迁移服务层**：
   - 拆出 `HistoryStore`、路径工具函数，更新引用。
4. **迁移大型组件**：
   - `SvgViewport`、`FileViewer`、`TabManager`、`Explorer` 依次迁移，每次迁移后运行 `npm run build` 确认无误。
5. **构建入口 orchestrator**：
   - 在 `main.ts` 中仅保留初始化流程和事件绑定。

## 后续验证
- 每完成一类模块迁移，执行 `npm run build` 及应用手动冒烟测试（启动、打开文件夹、拖拽历史）。
- 确认 `Doc/backups` 中备份文件齐全，方便随时回滚。

---
> 注：本方案为拆分指导文档，尚未对代码作出任何修改。待确认方案后，再按上述顺序实施。
