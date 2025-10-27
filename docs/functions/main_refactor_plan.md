# main.ts Orchestrator 拆分方案（最终版）

## 目标
- main.ts 仅保留“组装、调用”职责，不再直接持有复杂逻辑。
- 通过一系列 `setupXxx` 模块完成 DOM 获取、服务实例化、事件绑定等工作。
- 各模块间通过明确的输入/输出接口协作，便于测试与维护。

## 模块划分

### 1. `setupDom.ts`
- **位置**：`src/setup/setupDom.ts`
- **职责**：调用 `resolveDomRefs()` 并返回所有 DOM 引用；可在此对移动端/可选元素做容错与兜底。
- **输出**：`DomRefs` 对象。

### 2. `setupNotifications.ts`（可选精简）
- **位置**：`src/setup/setupNotifications.ts`
- **职责**：实例化 `Notification`，导出标准化的 `notify(message: string)`。便于后续替换 UI 通知组件。
- **输出**：`{ notifier, notify }`

### 3. `setupServices.ts`
- **位置**：`src/setup/setupServices.ts`
- **职责**：
  - 依赖 DOM refs 与 `notify`，构建核心服务：`HistoryStore`、`StartupScreen`、`SvgViewport`、`StatusBar`、`MermaidRenderer`、`FileViewer`、`TabManager`、`TabContextMenu`、`Explorer`。
  - 将各服务需要的回调（如 `notify`、`writeClipboardText`、`getRelativePathFromWorkspace`）注入。
- **输出**：对象包含上述实例及常用回调。

### 4. `setupWorkspaceState.ts`
- **位置**：`src/setup/setupWorkspaceState.ts`
- **职责**：
  - 维护 `workspaceRootPath`。
  - 暴露 `openWorkspace()`, `openFileEntry()`, `getRelativePathFromWorkspace()`, `selectWorkspace()` 等核心函数。
  - 处理历史记录写入、Tab 脏状态确认等。
- **依赖**：`Services` 输出（TabManager、Explorer、HistoryStore、StatusBar 等）。
- **输出**：`{ openWorkspace, openFileEntry, getRelativePathFromWorkspace }`

### 5. `setupStartupScreen.ts`
- **位置**：`src/setup/setupStartupScreen.ts`
- **职责**：使用 `StartupScreen` 实例，连接 `selectWorkspace` / `openWorkspace`；负责首屏历史刷新与状态管理。
- **输出**：可选返回 `{ startupScreenManager }`，并内部完成初始化调用。

### 6. `setupFolderPicker.ts`
- **位置**：`src/setup/setupFolderPicker.ts`
- **职责**：基于 `createFolderPicker`，结合 `openWorkspace` 创建 `selectAndOpenFolder`；也可接受 DOM refs 绑定按钮事件。
- **输出**：`{ selectAndOpenFolder }`

### 7. `setupBindings.ts`
- **位置**：`src/setup/setupBindings.ts`
- **职责**：集中处理所有 DOM 事件绑定
  - “打开文件夹”按钮、刷新按钮、复制路径 (`bindCopyablePath`) 等。
  - 引入 `selectAndOpenFolder`、`fileViewer`、`tabManager` 等依赖，统一注册。
- **输出**：无，内部执行绑定。

### 8. `setupKeyboardShortcuts.ts`
- **位置**：`src/setup/setupKeyboardShortcuts.ts`
- **职责**：注册全局快捷键（Ctrl/Cmd+S 保存、Tab 切换等当前 main.ts 中的键盘监听）。
- **输出**：可返回清理函数（以便未来卸载）。

### 9. `setupDragAndDrop.ts`
- **位置**：`src/setup/setupDragAndDrop.ts`
- **职责**：整合 `createDropHandler`、`NativeFileDrop`、window 级 `dragover/drop` 防默认逻辑，并注入 `openWorkspace`、`openFileEntry`。
- **输出**：可返回清理函数。

### 10. `setupGlobalGuards.ts`
- **位置**：`src/setup/setupGlobalGuards.ts`
- **职责**：统一处理 `beforeunload`、窗口关闭提醒等全局守护逻辑。

## 最终 orchestrator (`src/main.ts`) 流程建议
```ts
import { resolveDomRefs } from "./ui/domRefs";
import { setupNotifications } from "./setup/setupNotifications";
import { setupServices } from "./setup/setupServices";
import { setupWorkspaceState } from "./setup/setupWorkspaceState";
import { setupStartupScreen } from "./setup/setupStartupScreen";
import { setupFolderPicker } from "./setup/setupFolderPicker";
import { setupBindings } from "./setup/setupBindings";
import { setupKeyboardShortcuts } from "./setup/setupKeyboardShortcuts";
import { setupDragAndDrop } from "./setup/setupDragAndDrop";
import { setupGlobalGuards } from "./setup/setupGlobalGuards";

const dom = resolveDomRefs();
const { notifier, notify } = setupNotifications();
const services = setupServices(dom, notify);
const workspace = setupWorkspaceState(dom, services, notify);
setupStartupScreen(dom, services, workspace);
const folderPicker = setupFolderPicker(dom, workspace, notify);
setupBindings(dom, services, workspace, folderPicker);
setupKeyboardShortcuts(services, workspace);
setupDragAndDrop(dom, workspace, notify);
setupGlobalGuards(services);
```

## 实施顺序建议
1. 引入 `setupDom` + `setupNotifications`，替换 main.ts 顶部的 DOM 获取与通知实例化。
2. 实现 `setupServices`，迁移 Merid renderer、FileViewer、TabManager 等构造。
3. 迁移 `openWorkspace`／`openFileEntry` 等至 `setupWorkspaceState`。
4. 按顺序推出 `setupStartupScreen`、`setupFolderPicker`、`setupBindings`、`setupKeyboardShortcuts`、`setupDragAndDrop` 与 `setupGlobalGuards`。
5. 每迁移一区块运行 `npm run build` 验证。

> 注：若部分模块拆分后较小，可视需求合并（如 Notifications 与 Services）。关键是保持 main.ts 只 orchestrate，业务逻辑分散到可测试的 setup 模块。
