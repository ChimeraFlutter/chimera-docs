# AI智能修复Mermaid图表功能

## 功能概述

本功能集成了claude_controller_py Python AI服务，为XDoc-Typora2提供Mermaid图表的智能修复能力。当Mermaid图表渲染失败时，用户可以选择使用AI自动修复语法错误。

## 配置说明

### 1. 配置文件位置

AI功能配置文件位于项目根目录：`ai-config.json`

### 2. 配置项说明

```json
{
  "aiFix": {
    "enabled": false,                    // AI修复功能总开关
    "pythonPath": "python3.13",         // Python解释器路径
    "controllerWorkspace": "/Users/mac/ClaudePilot/claude_controller_py", // claude_controller_py工作区目录
    "timeout": 30000,                   // AI修复超时时间（毫秒）
    "retryCount": 3                     // 失败重试次数
  }
}
```

### 3. 配置步骤

1. 确保claude_controller_py已安装在指定目录
2. 确保Python 3.13可用
3. 修改`ai-config.json`中的配置项
4. 将`enabled`设置为`true`启用功能

## 使用流程

### 1. 工作区启动

当打开工作区文件夹时，系统会自动启动claude_controller_py服务：

```bash
python3.13 src/main.py start -w /path/to/projectA -t PROJECT_A
```

- `-w`: 工作区文件夹路径
- `-t`: 项目标识符

### 2. Mermaid错误检测

当Mermaid图表渲染失败时，系统会：
1. 提取错误的Mermaid代码到临时文件
2. 在界面上显示"AI修复"按钮
3. 用户点击后启动AI修复流程

### 3. AI修复过程

AI修复命令格式：

```bash
python3.13 src/main.py send -t PROJECT_A "你的问题" --wait --json
```

修复流程：
1. 将错误的Mermaid代码保存到临时文件
2. 构建问题描述，包含错误信息和原始代码
3. 调用AI服务进行分析和修复
4. 接收JSON格式的修复结果
5. 预览修复后的代码
6. 用户确认后替换原文档中的Mermaid代码

### 4. 工作区关闭

当关闭工作区时，系统会自动清理所有相关的Python进程：

```bash
# 清理claude_controller_py相关进程
pkill -f "python3.13 src/main.py"
```

## 临时文件处理

### 1. 文件位置

错误的Mermaid代码临时文件保存在系统临时目录：
- macOS: `/tmp/mermaid_fix_*.mmd`
- Windows: `%TEMP%\mermaid_fix_*.mmd`
- Linux: `/tmp/mermaid_fix_*.mmd`

### 2. 文件命名规则

临时文件格式：`mermaid_fix_[timestamp]_[random].mmd`

### 3. 自动清理

- 修复完成后自动删除临时文件
- 应用退出时清理所有临时文件
- 异常情况下的文件清理机制

## 错误处理

### 1. 常见错误类型

- **AI服务未启动**: 检查claude_controller_py是否正确安装和配置
- **Python路径错误**: 确认python3.13路径正确
- **网络连接问题**: AI服务需要网络连接
- **超时错误**: 调整timeout配置项

### 2. 重试机制

- 默认重试3次
- 每次重试间隔1秒
- 超过重试次数后显示错误信息

### 3. 日志记录

所有AI修复操作都会记录在应用日志中，便于问题排查：

```
[AI Fix] Start service for workspace: /path/to/projectA
[AI Fix] Send fix request for PROJECT_A
[AI Fix] Receive fix response: success
[AI Fix] Replace Mermaid code in document
```

## 安全考虑

### 1. 文件安全

- 临时文件路径验证，防止目录遍历攻击
- 文件内容长度限制，防止过大的输入
- 自动清理机制，避免敏感信息泄露

### 2. 进程管理

- 只启动配置中指定路径的Python服务
- 进程权限控制，避免未授权访问
- 异常退出时的进程清理

### 3. 数据传输

- AI请求内容过滤，避免发送敏感信息
- 响应数据验证，防止恶意代码注入
- 加密传输（如果claude_controller_py支持）

## 故障排除

### 1. AI修复按钮不显示

- 检查`ai-config.json`中`enabled`是否为`true`
- 确认Mermaid渲染确实失败
- 查看控制台是否有错误信息

### 2. AI修复无响应

- 检查claude_controller_py服务是否正常启动
- 确认Python路径和网络连接
- 查看应用日志中的详细错误信息

### 3. 修复结果不正确

- 检查发送给AI的问题描述是否准确
- 确认AI服务返回的JSON格式正确
- 验证修复后的Mermaid语法

### 4. 进程清理失败

- 手动清理Python进程：`pkill -f "python3.13 src/main.py"`
- 重启应用程序
- 检查系统权限设置

## 性能优化

### 1. 缓存机制

- 相同错误代码的修复结果缓存
- 避免重复调用AI服务
- 缓存有效期：24小时

### 2. 批量处理

- 支持同时修复多个Mermaid图表
- 并发请求限制：最多3个
- 队列管理机制

### 3. 资源管理

- 内存使用限制
- CPU占用监控
- 网络带宽控制

## 更新日志

### v1.0.0
- 初始版本发布
- 支持基本的AI修复功能
- 集成claude_controller_py服务
- 实现工作区生命周期管理