# 修复：Mermaid 在打包后的 macOS 应用中无法渲染

## 📋 问题描述

### 症状
- **开发模式**：`deno task tauri dev` 运行时，Mermaid 图表渲染正常
- **打包后**：`deno task tauri build` 生成的 `.app` 应用中，Mermaid 渲染失败
- **错误信息**：`No such file or directory (os error 2)`

### 影响范围
- 所有需要调用 `mmdc` (Mermaid CLI) 的功能
- 用户在打包后的应用中无法查看 Mermaid 图表
- 控制台显示：`[ERROR][Console]Mermaid 渲染失败 No such file or directory (os error 2)`

```mermaid
graph TD
    A[用户打开 MD 文件] --> B{检查 Mermaid 代码块}
    B -->|有| C[调用 mmdc 渲染]
    C --> D{开发模式?}
    D -->|是| E[✅ 渲染成功]
    D -->|否 - 打包后| F[❌ 找不到 mmdc]
    F --> G[显示错误: No such file or directory]
```

---

## 🔍 根本原因分析

### macOS GUI 应用的 PATH 环境变量问题

在 macOS 上，GUI 应用（从 Finder 或 Dock 启动）的行为与从终端启动的进程不同：

| 启动方式 | PATH 环境变量 | Shell 配置文件 |
|---------|-------------|--------------|
| **终端** | ✅ 继承 shell 配置 | `.zshrc`, `.bashrc` 等 |
| **GUI (Finder/Dock)** | ❌ 只有系统默认 PATH | 不读取用户配置 |

### 问题流程图

```mermaid
sequenceDiagram
    participant User as 用户
    participant App as Tauri App
    participant Rust as Rust 后端
    participant Shell as 系统 Shell

    User->>App: 打开包含 Mermaid 的文件
    App->>Rust: invoke("render_mermaid_from_content")
    Rust->>Rust: find_mmdc() - 使用 which("mmdc")

    alt 开发模式 (从终端启动)
        Rust->>Shell: which mmdc
        Shell-->>Rust: ✅ /opt/homebrew/bin/mmdc
        Rust->>Shell: 执行 mmdc -i input -o output
        Shell-->>Rust: ✅ 渲染成功
        Rust-->>App: 返回 SVG 内容
    else 打包后 (从 Finder 启动)
        Rust->>Shell: which mmdc
        Shell-->>Rust: ❌ 未找到 (PATH 中没有 /opt/homebrew/bin)
        Rust-->>App: ❌ 错误: No such file or directory
    end
```

### 技术细节

在 macOS 上：
- Homebrew (ARM64) 安装路径：`/opt/homebrew/bin/mmdc`
- Homebrew (Intel) 安装路径：`/usr/local/bin/mmdc`
- 这些路径在用户的 `.zshrc` 中配置，但 GUI 应用无法读取
- 系统默认 PATH 通常只包含：`/usr/bin:/bin:/usr/sbin:/sbin`

---

## 🚀 解决方案演进

### 方案 1：前端 Shell 插件（尝试但放弃）

#### 思路
使用 Tauri v2 的 `@tauri-apps/plugin-shell` 在前端直接调用 mmdc。

#### 实施步骤
1. 安装前端依赖：`@tauri-apps/plugin-shell` (已有)
2. 配置 capabilities：`execute-mmdc.json`
3. 前端代码使用 `Command.create("run-mmdc", args)`

#### 失败原因
```typescript
// 前端代码尝试
const cmd = Command.create("run-mmdc", ["-i", input, "-o", output]);
const output = await cmd.execute();
// ❌ 仍然报错：No such file or directory
```

**问题**：
- capabilities 中 `"cmd": "mmdc"` 依然依赖 PATH 查找
- 使用完整路径 `"/opt/homebrew/bin/mmdc"` 会导致 ARM/Intel Mac 不兼容
- 需要为不同架构和安装路径硬编码配置

#### 教训
前端 shell 插件适合：
- 调用应用自带的 sidecar 程序
- 执行固定路径的系统命令

不适合：
- 依赖用户环境配置的第三方工具
- 需要 PATH 环境变量的命令

---

### 方案 2：fix-path-env（✅ 成功）

#### 核心思路
在应用启动的**最早期**修复 PATH 环境变量，让所有后续的命令调用都能正常工作。

#### 工作原理流程图

```mermaid
graph LR
    A[应用启动] --> B[fix_path_env::fix]
    B --> C{读取 Shell 配置}
    C --> D[~/.zshrc]
    C --> E[~/.bashrc]
    C --> F[~/.profile]
    D --> G[提取 PATH 变量]
    E --> G
    F --> G
    G --> H[设置到当前进程]
    H --> I[应用其余初始化]
    I --> J[所有命令现在能找到 mmdc]

    style B fill:#90EE90
    style J fill:#90EE90
```

#### 实施步骤

##### 1. 添加 Rust 依赖

修改 `src-tauri/Cargo.toml`：

```toml
[dependencies]
# ... 其他依赖 ...
fix-path-env = { git = "https://github.com/tauri-apps/fix-path-env-rs" }
```

##### 2. 修改应用入口

修改 `src-tauri/src/lib.rs` 的 `run()` 函数：

```rust
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // ⭐ 修复 PATH 环境变量（必须在最早期执行）
    // 这解决了打包后的 macOS app 无法访问 shell PATH 的问题
    if let Err(e) = fix_path_env::fix() {
        eprintln!("Warning: Failed to fix PATH environment: {}", e);
    }

    // 初始化日志系统
    if let Err(err) = init_logging() {
        eprintln!("Failed to initialize logging: {}", err);
    }

    // 其余代码保持不变...
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // ...
}
```

**关键点**：
- ✅ 必须在所有其他初始化之前调用
- ✅ 失败时只警告，不阻止应用启动
- ✅ 修复后，现有的 `find_mmdc()` 和 `which("mmdc")` 都能正常工作

##### 3. 清理未使用的代码

删除之前尝试的前端 shell 插件代码：
- 删除 `renderMermaidWithShell()` 函数
- 删除 `import { Command } from "@tauri-apps/plugin-shell"`
- 保持使用原有的 Rust 后端 `render_mermaid_from_content`

##### 4. 编译和打包

```bash
# 编译测试
cargo build

# 前端构建
deno task build

# 打包应用
deno task tauri build
```

##### 5. 测试验证

```bash
# 运行打包后的应用
open src-tauri/target/release/bundle/macos/xdoc-typora2.app

# 打开包含 Mermaid 图表的 MD 文件
# ✅ 应该能正常渲染
```

---

## 📊 最终解决方案架构

```mermaid
graph TB
    subgraph "应用启动流程"
        A[main] --> B[run]
        B --> C[fix_path_env::fix]
        C --> D[读取 ~/.zshrc 等]
        D --> E[设置 PATH 环境变量]
        E --> F[初始化日志]
        F --> G[启动 Tauri Builder]
    end

    subgraph "Mermaid 渲染流程"
        H[前端请求渲染] --> I[invoke render_mermaid_from_content]
        I --> J[Rust: find_mmdc]
        J --> K[which mmdc]
        K --> L{PATH 中有 mmdc?}
        L -->|是| M[✅ /opt/homebrew/bin/mmdc]
        M --> N[执行 mmdc -i -o]
        N --> O[返回 SVG]
        O --> P[前端显示图表]
    end

    E -.修复 PATH.-> L

    style C fill:#90EE90
    style E fill:#90EE90
    style M fill:#90EE90
    style P fill:#90EE90
```

---

## 🎯 关键收获

### 为什么这个方案有效？

1. **一次修复，全局生效**
   - 修复 PATH 后，所有依赖环境变量的功能都能工作
   - 不仅是 mmdc，还包括 node、python、npm 等

2. **保持代码简洁**
   - 无需修改现有的 `find_mmdc()` 逻辑
   - 无需硬编码多个平台的路径
   - 无需在前端处理命令执行

3. **跨平台兼容**
   - fix-path-env 支持 macOS、Linux、Windows
   - 自动识别不同 shell 配置文件
   - 适应不同的安装路径（Homebrew ARM64/Intel）

4. **性能影响小**
   - 只在应用启动时执行一次
   - 读取配置文件的开销可忽略
   - 不影响运行时性能

### 通用性

这个修复方案不仅适用于 mmdc，还解决了其他类似问题：
- ✅ AI 服务调用 Python 脚本
- ✅ 调用 npm、node 等 Node.js 工具
- ✅ 使用 Git 命令
- ✅ 任何需要从 PATH 查找的系统命令

---

## 📚 参考资料

### 相关文档
- [Tauri v2 Shell Plugin 官方文档](https://v2.tauri.app/plugin/shell/)
- [fix-path-env-rs GitHub](https://github.com/tauri-apps/fix-path-env-rs)
- [macOS PATH 环境变量问题](https://stackoverflow.com/questions/135688/setting-environment-variables-on-os-x)

### 相关 Issue
- [Tauri #4401: GUI apps don't inherit PATH on macOS](https://github.com/tauri-apps/tauri/issues/4401)
- [Tauri #3885: Shell plugin doesn't work in production](https://github.com/tauri-apps/tauri/discussions/3885)

### 涉及的文件

修改的文件：
- `src-tauri/Cargo.toml` - 添加 fix-path-env 依赖
- `src-tauri/src/lib.rs` - 在 `run()` 函数中调用 fix
- `src/ui/mermaidRenderer.ts` - 清理未使用的代码

配置文件（保持不变）：
- `src-tauri/capabilities/execute-mmdc.json` - Mermaid 渲染权限
- `src-tauri/tauri.conf.json` - Tauri 配置

---

## ⚠️ 注意事项

### 潜在问题

1. **用户没有配置 shell**
   - 极少数情况下，用户可能没有 `.zshrc` 等配置文件
   - fix-path-env 会安全失败，只打印警告

2. **PATH 配置错误**
   - 如果用户的 shell 配置文件有语法错误
   - fix-path-env 可能无法正确解析 PATH

3. **性能考虑**
   - 首次启动会慢几毫秒（读取配置文件）
   - 对用户体验影响可忽略

### 最佳实践

1. **错误处理**
   ```rust
   if let Err(e) = fix_path_env::fix() {
       eprintln!("Warning: Failed to fix PATH environment: {}", e);
       // 继续运行，不阻止应用启动
   }
   ```

2. **降级方案**
   - 保留 `find_mmdc()` 中的多路径检查
   - 如果 PATH 修复失败，仍能使用硬编码路径

3. **用户提示**
   - 如果 mmdc 仍然找不到，提供安装指引
   - 显示当前 PATH 信息便于调试

---

## 🎉 总结

通过使用 `fix-path-env-rs` 库，我们成功解决了打包后的 macOS 应用无法找到 `mmdc` 命令的问题。

**核心原因**：macOS GUI 应用无法访问用户 shell 配置的 PATH 环境变量

**解决方案**：在应用启动时读取 shell 配置并修复 PATH

**效果**：
- ✅ 开发和生产环境行为一致
- ✅ 代码改动最小
- ✅ 跨平台兼容
- ✅ 性能影响可忽略

**适用场景**：所有需要调用系统命令的 Tauri 应用

---

**文档创建时间**：2025-11-03
**修复人员**：Claude Code
**测试状态**：✅ 已在 macOS (ARM64) 上验证成功
