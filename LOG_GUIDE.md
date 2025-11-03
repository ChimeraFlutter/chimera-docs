# XDoc-Typora2 日志系统使用指南

本文档介绍了如何查看和使用 XDoc-Typora2 应用的日志功能。

## 📋 日志系统概述

XDoc-Typora2 现在配备了完整的日志系统，支持 TypeScript 和 Rust 两端的日志记录。日志系统会自动记录应用运行过程中的重要信息、警告和错误。

## 🔧 日志功能特性

### 1. 自动日志记录
- **TypeScript 前端**: 自动捕获所有 `console.log/warn/error/debug/info` 输出
- **Rust 后端**: 记录文件系统操作、AI 服务状态、Mermaid 渲染等
- **全局错误处理**: 自动捕获未处理的异常和 Promise 拒绝

### 2. 日志文件位置
- **macOS**: `~/Library/Application Support/XDoc-Typora2/logs/app.log`
- **Windows**: `%APPDATA%\XDoc-Typora2\logs\app.log`
- **Linux**: `~/.config/xdoc-typora2/logs/app.log`

### 3. 日志级别
- `DEBUG`: 调试信息
- `INFO`: 一般信息
- `WARN`: 警告信息
- `ERROR`: 错误信息

## 🚀 如何使用日志功能

### 1. 打开日志查看器

**快捷键方式:**
- `Cmd/Ctrl + L`: 打开/关闭日志查看器

**程序方式:**
```typescript
import { toggleLogViewer, showLogViewer } from './src/ui/logViewer';

// 切换显示/隐藏
toggleLogViewer();

// 直接显示
showLogViewer();
```

### 2. 日志查看器功能

日志查看器提供了以下功能：

#### 🔍 搜索和过滤
- **搜索框**: 搜索日志内容和分类
- **级别过滤**: 按日志级别（DEBUG/INFO/WARN/ERROR）过滤
- **实时更新**: 新日志会自动显示在查看器中

#### 📋 管理操作
- **刷新**: 重新加载日志内容
- **清空**: 清除当前内存中的日志
- **导出**: 将日志导出为 `.log` 文件
- **打开文件夹**: 在文件管理器中打开日志文件夹

#### 🎨 界面特性
- **语法高亮**: 不同级别的日志使用不同颜色
- **时间戳**: 显示每条日志的精确时间
- **分类显示**: 显示日志来源分类
- **数据展示**: 支持结构化数据的展示

### 3. 在代码中使用日志

```typescript
import { log } from './src/core/services/logger';

// 记录不同级别的日志
log.debug('Component', '组件初始化开始');
log.info('Service', '服务启动成功');
log.warn('Performance', '操作耗时较长', { duration: 1500 });
log.error('Network', '网络请求失败', { url: '/api/data', error: 'timeout' });
```

### 4. 查看日志文件

**直接查看日志文件:**
```bash
# macOS
cat ~/Library/Application\ Support/XDoc-Typora2/logs/app.log

# Windows
type %APPDATA%\XDoc-Typora2\logs\app.log

# Linux
cat ~/.config/xdoc-typora2/logs/app.log
```

**实时监控日志:**
```bash
# macOS/Linux
tail -f ~/Library/Application\ Support/XDoc-Typora2/logs/app.log

# Windows (PowerShell)
Get-Content "$env:APPDATA\XDoc-Typora2\logs\app.log" -Wait
```

## 🐛 调试和故障排除

### 1. 开发环境调试

在开发环境中，你可以：
- 使用 `Cmd/Ctrl + L` 快速打开日志查看器
- 使用 `F12` 打开浏览器开发者工具
- 查看控制台输出和网络请求

### 2. 生产环境调试

在生产构建中：
- 日志会自动写入文件系统
- 通过日志查看器查看运行时日志
- 使用 `F12` 打开开发者工具（已启用）

### 3. 常见问题

**Q: 日志文件太大怎么办？**
A: 系统会自动管理日志文件大小，你也可以在日志查看器中导出并清空日志。

**Q: 如何获取特定时间的日志？**
A: 使用日志查看器的搜索功能，或者直接查看日志文件并使用文本搜索。

**Q: 日志查看器打不开怎么办？**
A: 检查浏览器控制台是否有错误信息，或者直接查看日志文件。

## 📝 最佳实践

### 1. 日志记录建议
- 使用合适的日志级别
- 包含上下文信息
- 记录错误时的完整堆栈信息
- 避免记录敏感信息

### 2. 性能考虑
- 在高频操作中谨慎使用 DEBUG 级别日志
- 大数据对象应该进行适当截断
- 避免在循环中记录过多日志

### 3. 安全注意事项
- 不要在日志中记录密码或敏感信息
- 定期清理日志文件
- 在生产环境中适当调整日志级别

## 🔧 高级配置

### 环境变量配置

可以通过环境变量调整日志行为：

```bash
# 设置日志级别
export RUST_LOG=info
export LOG_LEVEL=debug

# 设置日志文件路径
export LOG_PATH=/custom/path/to/logs
```

### 自定义日志配置

如果需要自定义日志行为，可以修改以下文件：
- `src/core/services/logger.ts`: 前端日志配置
- `src-tauri/src/lib.rs`: Rust 后端日志配置

## 📞 获取帮助

如果遇到日志相关的问题：

1. 首先查看应用内的日志查看器
2. 检查日志文件内容
3. 查看 GitHub Issues 中的相关问题
4. 提交新的 Issue 并附上相关日志信息

---

*最后更新: 2025-11-02*