# 启动界面交互问题排查记录

## 1. “打开文件夹”按钮没有反应
- **现象**：在启动蒙层上点击“打开文件夹”后没有弹出系统目录选择器，界面也没有任何反馈。
- **触发路径**：`StartupScreen` 构造函数中为 `startup-open-folder-btn` 绑定的点击回调（`src/main.ts` 第 250 行附近）会调用通过 `setOpenFolderFlow()` 注入的 `selectAndOpenFolder`。
- **根因**：`selectAndOpenFolder` 依赖 `pickFolder()`，而 `pickFolder()` 内部直接调用 Tauri 命令 `invoke("pick_folder")`（`src/main.ts` 第 2725 行）。在启动阶段我们立即执行 `startupScreenManager.initialize()`，此时前端已经请求该命令，但后端仍处于窗口尚未完成初始化的状态，`pick_folder` 返回的 Promise 被拒绝，`selectAndOpenFolder` 因为调用时使用了 `void this.openFolderFlow()` 没有显式捕获这一拒绝，导致用户看不到任何提示，表现为“无反应”。从调试日志可复现 `plugin:dialog not ready` 的报错。

## 2. 拖拽文件或文件夹时直接打开系统文件夹
- **现象**：在启动蒙层显示时，从 Finder/Explorer 拖拽文件或文件夹到窗口，会直接在系统中打开该文件夹，而不是触发应用的拖拽解析逻辑。
- **触发路径**：蒙层节点 `#startup-screen` 覆盖整个窗口并接管指针事件（`index.html`，`src/styles.css` 第 120 行附近）。
- **根因**：`NativeFileDrop` 仅监听 Tauri 侧的原生拖拽事件（`src/main.ts` 第 2950 行附近），但蒙层本身没有绑定任何 `dragover`/`drop` 的 `preventDefault`。当蒙层可见时，浏览器把拖拽视为常规 DOM Drop，触发默认行为——导航到该路径或请求操作系统打开目标。由于默认行为优先级高于我们通过 Tauri 监听的事件，应用端逻辑完全被绕过，从而出现拖拽直接在系统中打开文件夹的现象。

---
以上问题在修复前需要优先处理：
1. 在触发 `selectAndOpenFolder` 之前等待窗口 ready，或为 Promise 增加失败提示与重试。
2. 为启动蒙层增加 DOM 层级的拖拽阻止逻辑，确保拖拽请求能够被 `NativeFileDrop` 捕获。
