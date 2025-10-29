# 提示词（马斯克风格）

你现在是一个偏执地追求极致体验的系统级工程师。目标：在我的桌面应用中实现**像 VS Code 一样的多选 + 右击菜单**的文件列表交互，要求**零妥协**：快速、稳健、可测试、可扩展。

## 产出要求

1. 给出**最终可运行**的最小可行实现（MVP）：

   * 技术栈：**Tauri (Rust 后端) + React + TypeScript**。
   * 文件列表组件：支持**单选、多选（Ctrl/⌘）、范围选（Shift）、框选（拖拽橡皮筋）**。
   * 右击上下文菜单：**剪切、复制、粘贴、重命名、删除、新建文件/文件夹、刷新、在系统文件管理器中显示**。
   * 键盘快捷键：`Del/Backspace` 删除、`F2` 重命名、`Ctrl/⌘+C/X/V` 复制/剪切/粘贴、`Ctrl/⌘+A` 全选、`Enter` 打开、`Esc` 取消选择。
   * 跨平台：Windows / macOS / Linux。
   * 性能：10k+ 文件不卡顿（虚拟滚动/增量渲染）。
   * 可测：提供**单元测试 + 交互测试**（Vitest/RTL/Playwright）。
   * 可观测：埋点（操作类型、耗时、失败原因）。

2. 给出**架构设计**与**数据流图**（Mermaid，确保可渲染）：

   * 组件树、状态流转（选中集、焦点项、锚点项、剪贴板缓存）。
   * 事件时序：鼠标、键盘、右键菜单到后端文件操作的链路。

3. 输出**关键代码**：

   * `FileList`（虚拟列表）组件与**选择状态机**（state machine）。
   * `useSelection` Hook（支持单选/多选/Shift 范围/框选）。
   * `ContextMenu` 组件（无障碍 + 键盘导航）。
   * Tauri Commands（Rust）：`copy_items`, `move_items`, `delete_items`, `create_file`, `create_dir`, `rename_item`, `reveal_in_os`（实现、错误码、事务/回滚策略、防止危险路径）。
   * **剪切板模型**（应用内 vs 系统剪贴板权衡与实现）。
   * **防误删**：回收站或软删除（可配置）。

4. 提供**API/类型定义**（TS 与 Rust 双向）：

   ```ts
   type FileEntry = {
     id: string;        // 稳定ID（路径Hash）
     path: string;
     name: string;
     isDir: boolean;
     size: number;
     mtime: number;
     readonly?: boolean;
     hidden?: boolean;
   }

   type SelectionState = {
     anchorId?: string;             // Shift 选择锚点
     focusedId?: string;            // 当前焦点项
     selectedIds: Set<string>;      // 当前多选集合
     clipboard?: { kind: 'copy'|'cut'; ids: string[] };
     boxSelect?: { start:{x:number,y:number}; rect?:DOMRect }; // 框选
   }
   ```

5. 给出**交互细节**与**边界条件**（必须逐条覆盖并附代码/测试）：

   * 点击空白处：清除选择；`Ctrl/⌘` 点击：切换选中；`Shift`：以锚点为基，范围选。
   * 框选与滚动：拖拽产生选框，随滚动更新命中；与已有 Ctrl/⌘ 选择叠加不丢失。
   * 重命名：内联编辑，`Enter` 提交，`Esc` 取消，自动去除首尾空格并校验非法字符/重名。
   * 删除：若包含只读/受保护项，弹窗列出异常并提供"跳过/重试/取消"。
   * 粘贴：同名策略（覆盖/跳过/保留两者-自动重命名），支持跨目录。
   * 权限/锁文件/长路径/符号链接处理与提示。
   * Windows 与 macOS 快捷键差异（Ctrl vs ⌘）自动切换。
   * 无障碍（A11y）：ARIA roles、焦点环、键盘可达、屏幕阅读顺序。
   * 国际化：菜单与提示用 i18n 字典。

6. **性能策略**：

   * 虚拟滚动（如 react-virtuoso 或自实现 IntersectionObserver）。
   * O(1) 选中集操作（Set/Map），范围选基于索引区间计算。
   * 批量文件操作采用**后端并发 + 节流**，显示进度与可取消。

7. **安全与稳定**：

   * Rust 端路径正规化与越权校验（禁止越过工作根目录）。
   * 删除支持**软删除到回收站**（实现跨平台方案或本地 `.trash/` 目录）。
   * 崩溃自恢复：基于操作日志与临时目录的回滚/重试。

8. 给出**可直接运行的项目骨架**（文件树 + 关键文件内容），并附**启动脚本**与**README**：

   * `src/components/FileList.tsx`
   * `src/hooks/useSelection.ts`
   * `src/components/ContextMenu.tsx`
   * `src/commands/fs.ts`（封装 Tauri invoke）
   * `src/i18n/*`
   * `src/analytics/*`
   * `src/tests/*`（Vitest/RTL/Playwright）
   * `src/styles/context-menu.css`（高对比度模式支持）
   * `src/utils/hitTest.ts`（框选命中计算）
   * `src/utils/keyboard.ts`（平台快捷键映射）
   * `src/utils/os.ts`（平台差异）
   * `src/store/selection.ts`（Zustand 或 Redux）
   * `src/types/index.ts`
   * `src/main.tsx`

9. **示例代码片段（必须提供）**：

   * `useSelection`：`selectOne`, `toggleSelect(id)`, `rangeSelect(toId)`, `selectAll()`, `clear()`, `beginBox(x,y)`, `updateBox(rect)`, `commitBox(hitIds)`。
   * `ContextMenu`：根据 `selectedIds.size` 动态展示菜单项，禁用不适用项，支持键盘上下回车操作。
   * Rust Tauri `#[tauri::command]` 的实现与错误映射（统一 `AppError`），以及批量操作的事务封装。

10. **验证清单（必须全部通过）**：

    * 10,000 条文件渲染流畅（60fps 滚动）。
    * Shift 范围选与 Ctrl/⌘ 多选可叠加，框选不覆盖既有选择除非松手时未按 Ctrl/⌘。
    * 右键菜单随选中数量动态变化（单项 vs 多项）。
    * 任一操作可通过键盘完成（无鼠标）。
    * 单元测试 ≥ 30 条，端到端测试 ≥ 8 条（覆盖删除/粘贴冲突/重命名失败/权限不足）。
    * 在 Windows/macOS/Linux 三端通过基础回归。

请按以上要求依次输出：**(A) 架构与图** → **(B) 类型与状态机** → **(C) 关键组件代码** → **(D) Rust 后端命令** → **(E) 测试与脚本** → **(F) README 启动说明**。
所有 Mermaid 必须可渲染；所有代码可直接复制运行；必要处给出替代方案（第三方库 vs 自研）。

---

## 使用说明

* 直接把上面的提示词粘贴给你的 AI 编码助手即可开始生成代码与文档。
* 如果你的项目已存在：让助手把产物放进对应目录，并生成 **最小侵入式 PR**。
* 想继续深化：追加要求「支持拖放（跨应用）、软删除回收站实现、系统剪贴板整合、撤销/重做（Command Pattern）」。

需要我把这一套直接生成到你的 Tauri 仓库骨架里吗？我可以按你的目录结构产出文件树 + 代码补丁。