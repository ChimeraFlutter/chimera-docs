# 弹窗系统文档

## 概述

XDoc-Typora2 使用自定义弹窗系统来替代在 Tauri 环境下不工作或样式不一致的原生 `window.prompt()` 和 `window.confirm()`。所有弹窗都具有统一的深色主题风格。

## 组件位置

主要弹窗组件位于：`src/ui/inputDialog.ts`

## 可用的弹窗类型

### 1. 输入弹窗 (showInputDialog)

用于获取用户文本输入，替代 `window.prompt()`。

```typescript
import { showInputDialog } from "../ui/inputDialog";

const result = await showInputDialog("请输入文件名", "默认值");
if (result !== null) {
  console.log("用户输入:", result);
} else {
  console.log("用户取消输入");
}
```

**参数：**
- `message: string` - 显示给用户的提示信息
- `defaultValue?: string` - 输入框的默认值（可选）

**返回值：**
- `Promise<string | null>` - 用户输入的文本，如果用户取消则返回 `null`

### 2. 确认弹窗 (showConfirmDialog)

用于获取用户确认，替代 `window.confirm()`。

```typescript
import { showConfirmDialog } from "../ui/inputDialog";

const confirmed = await showConfirmDialog("确定要删除这个文件吗？");
if (confirmed) {
  console.log("用户确认操作");
} else {
  console.log("用户取消操作");
}
```

**参数：**
- `message: string` - 显示给用户的确认信息

**返回值：**
- `Promise<boolean>` - 用户是否确认操作

## 设计规范

### 颜色主题

**背景色：**
- 遮罩层：`rgba(20, 26, 38, 0.6)` - 深色半透明
- 对话框：`#232736` - 深蓝灰色
- 输入框：`#1e1e1e` - 深色背景

**强调色：**
- 主按钮（确定）：`#33406a` - 深蓝色
- 次要按钮（取消）：透明背景 + `#2f3547` 边框
- 悬停状态：`#2f3447` - 稍浅的蓝灰色

**文本颜色：**
- 主要文本：`#dbe3ff` - 浅蓝白色
- 次要文本：`#a8b2cc` - 中灰色
- 按钮文本：`#ffffff` - 白色

### 交互设计

**按钮状态：**
- 正常状态：标准颜色
- 悬停状态：背景色变化 + 1px 向上位移 + 阴影
- 焦点状态：输入框显示蓝色边框和光晕效果

**动画效果：**
- 入场动画：淡入 + 向上滑动
- 动画时长：200ms ease-out
- 状态转换：150ms ease

**键盘支持：**
- `Enter` 键：确认操作
- `Escape` 键：取消操作
- 自动聚焦：输入弹窗聚焦输入框，确认弹窗聚焦确定按钮

## 使用场景

### 文件操作确认
```typescript
// 删除文件确认
const confirmed = await showConfirmDialog(
  `删除文件"${fileName}"后无法恢复，确定继续吗？`
);
if (!confirmed) return;

// 重命名文件
const newName = await showInputDialog("输入新名称", oldName);
if (newName && newName !== oldName) {
  await renameFile(oldName, newName);
}
```

### 数据保存确认
```typescript
// 关闭未保存文件
const confirmed = await showConfirmDialog(
  `文件 "${fileName}" 存在未保存的更改，确定要关闭吗？`
);
if (!confirmed) return;
```

### 工作区切换
```typescript
// 切换工作区确认
const confirmed = await showConfirmDialog(
  `当前仍有未保存的更改，切换工作区会丢失这些修改，是否继续？`
);
if (!confirmed) return;
```

## 样式特性

### 统一性
- 所有弹窗使用相同的深色主题
- 一致的字体、间距、圆角和阴影效果
- 统一的动画和交互体验

### 可访问性
- 支持键盘导航
- 清晰的视觉层次
- 足够的颜色对比度
- 合适的焦点指示器

### 响应式设计
- 最小宽度：320px
- 最大宽度：480px
- 自适应高度，基于内容
- 在小屏幕设备上自适应

## 最佳实践

1. **消息简洁明了**：使用直接、简洁的提示信息
2. **提供上下文**：在消息中包含相关文件名或操作信息
3. **合理使用默认值**：为输入弹窗提供合理的默认值
4. **异步处理**：始终使用 `await` 处理弹窗返回值
5. **错误处理**：适当处理用户取消操作的情况

## 技术实现

### 事件处理
- 点击遮罩层关闭弹窗（返回取消/空值）
- ESC 键取消操作
- Enter 键确认操作
- 按钮点击事件

### 生命周期
1. 创建 DOM 元素
2. 添加样式和事件监听器
3. 插入到文档并显示动画
4. 等待用户交互
5. 清理 DOM 元素和事件监听器

### 内存管理
- 弹窗关闭时自动清理 DOM 元素
- 移除事件监听器防止内存泄漏
- 清理动态创建的 CSS 样式标签

## 维护指南

### 修改样式
- 样式定义在 `src/ui/inputDialog.ts` 中
- 使用 CSS-in-JS 方式，便于维护
- 修改时注意保持两种弹窗的一致性

### 添加新功能
- 在现有文件中添加新的弹窗函数
- 保持相同的命名约定和接口设计
- 确保新弹窗遵循现有的设计规范

### 测试
- 测试键盘交互（Enter/Escape）
- 测试点击交互（按钮/遮罩层）
- 测试在不同屏幕尺寸下的显示效果
- 测试与其他 UI 元素的 z-index 层级关系