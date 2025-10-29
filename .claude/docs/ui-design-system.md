# UI 设计系统文档

## 概述

XDoc-Typora2 采用现代化的深色主题设计系统，为用户提供一致���专业的视觉体验。设计系统定义了颜色、字体、间距、组件样式等规范。

## 颜色系统

### 主色调

**背景色：**
- 主背景：`#1e1e1e` - 深灰黑色
- 次级背景：`#202330`, `#232736` - 深蓝灰色
- 三级背景：`#2f3447` - 中等蓝灰色

**边框色：**
- 主边框：`#2d3241` - 深灰蓝色
- 次级边框：`#2f3547`, `#37425a` - 中等灰蓝色
- 高亮边框：`rgba(69, 84, 120, 0.82)` - 半透明蓝边

**强调色：**
- 主色调：`#33406a` - 深蓝色
- 悬停色：`#2f3447` - 稍浅的蓝灰色
- 激活色：`#37425a` - 更深的蓝灰色

### 文本色

**主要文本：**
- 主文本：`#d4d4d4`, `#dbe3ff` - 浅灰色/浅蓝白色
- 次要文本：`#a8b2cc`, `#c3ceee` - 中灰色
- 占位符文本：`#6b7280` - 暗灰色

**状态文本：**
- 成功：绿色调（暂未定义具体值）
- 警告：黄色调（暂未定义具体值）
- 错误：红色调（暂未定义具体值）

### 叠加层效果

**遮罩层：**
- 标准遮罩：`rgba(20, 26, 38, 0.6)` - 深色半透明
- 轻量遮罩：`rgba(0, 0, 0, 0.3)` - 浅色半透明

**阴影效果：**
- 标准阴影：`0 18px 36px rgba(0, 0, 0, 0.45)` - 深度阴影
- 轻量阴影：`0 4px 6px rgba(0, 0, 0, 0.3)` - 浅层阴影
- 内光效果：`0 1px 0 rgba(255, 255, 255, 0.04) inset` - 精致的顶部高光

## 字体系统

### 字体族

**系统字体栈：**
```css
font-family: "Inter", "Segoe UI", "Noto Sans SC", system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
```

**字体权重：**
- 轻量：`400` (默认)
- 中等：`500`
- 粗体：`600`

### 字号规范

**主要文本：**
- 标题：16-18px
- 正文：15px (基础字号)
- 小字：14px
- 微字：12-13px

**组件文本：**
- 按钮文本：14px
- 输入框：14px
- 标签：12-13px

## 间距系统

### 基础间距单位

使用 4px 作为基础单位：
- xs: 4px
- sm: 8px
- md: 12px
- lg: 16px
- xl: 20px
- xxl: 24px

### 组件间距

**内边距 (padding)：**
- 小组件：8px 12px
- 中组件：12px 16px
- 大组件：16px 24px
- 弹窗：24px

**外边距 (margin)：**
- 元素间距：8px, 12px
- 组间距：16px, 20px
- 区域间距：24px+

## 圆角系统

**圆角半径：**
- 小元素：4px - 按钮、输入框
- 中等组件：6px - 小卡片
- 大组件：8px - 面板
- 弹窗：10px - 对话框
- 特殊：12px - 大型弹窗

## 按钮系统

### 主要按钮

**样式：**
```css
background: #33406a;
color: #ffffff;
border: 1px solid #33406a;
border-radius: 8px;
padding: 8px 20px;
```

**状态：**
- 悬停：`background: #2f3447; transform: translateY(-1px);`
- 激活：`background: #37425a;`
- 禁用：`opacity: 0.45; cursor: not-allowed;`

### 次要按钮

**样式：**
```css
background: transparent;
color: #a8b2cc;
border: 1px solid #2f3547;
border-radius: 8px;
padding: 8px 20px;
```

**状态：**
- 悬停：`background: rgba(62, 74, 110, 0.55); color: #dfe7ff;`
- 激活：`background: rgba(70, 86, 128, 0.65);`

## 输入框系统

### 标准输入框

**默认状态：**
```css
background: #1e1e1e;
border: 2px solid #2f3547;
color: #d4d4d4;
border-radius: 8px;
padding: 12px 16px;
```

**焦点状态：**
```css
border-color: #33406a;
background: #202330;
box-shadow: 0 0 0 2px rgba(128, 164, 255, 0.2);
```

## 动画系统

### 过渡效果

**标准过渡：**
```css
transition: all 0.15s ease;
```

**动画类型：**
- 淡入淡出：`fadeIn` - 0.2s ease-out
- 滑动：`slideUp` - 0.2s ease-out
- 缩放：`scale` - 0.15s ease

### 微交互

**按钮交互：**
- 悬停：0.15s ease
- 点击：瞬时反馈 + 0.1s 恢复

**输入框交互：**
- 焦点：0.2s ease
- 验证反馈：0.15s ease

## 弹窗系统

### 遮罩层

**样式：**
```css
background: rgba(20, 26, 38, 0.6);
backdrop-filter: none; // 无模糊效果
```

### 对话框

**容器：**
```css
background: #232736;
border: 1px solid rgba(69, 84, 120, 0.82);
border-radius: 10px;
box-shadow: 0 18px 36px rgba(0, 0, 0, 0.45);
min-width: 320px;
max-width: 480px;
```

## 组件规范

### 通知组件

**样式：**
```css
background: rgba(31, 38, 57, 0.92);
border: 1px solid rgba(128, 164, 255, 0.35);
color: #dbe3ff;
border-radius: 6px;
```

### 菜单组件

**右击菜单：**
```css
background: rgba(28, 34, 48, 0.96);
border: 1px solid rgba(69, 84, 120, 0.82);
border-radius: 10px;
backdrop-filter: blur(14px);
```

### 工具栏

**样式：**
```css
background: #20232b;
border-bottom: 1px solid #2d3241;
```

## 响应式设计

### 断点系统

- 小屏：< 768px
- 中屏：768px - 1024px
- 大屏：> 1024px

### 适配规则

**弹窗：**
- 小屏：宽度 90%，最小 280px
- 中屏：宽度 80%，最小 320px
- 大屏：固定宽度 400-480px

**按钮：**
- 小屏：减小内边距 6px 16px
- 中屏：标准内边距 8px 20px
- 大屏：保持标准尺寸

## 可访问性

### 颜色对比度

- 文本对比度：> 4.5:1 (AA 级别)
- 大文本对比度：> 3:1
- 交互元素对比度：> 3:1

### 焦点管理

**焦点指示器：**
```css
outline: 2px solid #33406a;
outline-offset: 2px;
```

**键盘导航：**
- Tab 键顺序逻辑清晰
- 所有交互元素可访问
- 提供跳过导航选项

### ARIA 标签

- ��用语义化 HTML 标签
- 提供适当的 aria-label
- 状态变化时通知屏幕阅读器

## 使用指南

### 颜色使用

**主色应用：**
- 重要操作、主要按钮
- 链接、可点击元素
- 强调内容

**中性色应用：**
- 背景、边框
- 次要按钮
- 分隔线

**状态色应用：**
- 成功：绿色调
- 警告：黄色调
- 错误：红色调
- 信息：蓝色调

### 间距应用

**紧密布局：** 4px, 8px
- 表单元素之间
- 工具栏按钮

**标准布局：** 12px, 16px
- 内容区域
- 卡片间距

**宽松布局：** 20px, 24px+
- 主要区域分隔
- 弹窗内边距

## 开发规范

### CSS 类命名

使用 BEM 命名规范：
```css
.component-name {}
.component-name__element {}
.component-name--modifier {}
```

### 组件开发

**原则：**
- 单一职责
- 可复用性
- 可维护性
- 响应式友好

**结构：**
- 容器（Container）
- 头部（Header）
- 内容（Content）
- 底部（Footer）
- 状态（State）

### 性能优化

**CSS 优化：**
- 避免复杂选择器
- 使用 transform 和 opacity 进行动画
- 合理使用 will-change

**JavaScript 优化：**
- 事件委托
- 防抖和节流
- 懒加载和按需加载

## 维护和扩展

### 版本控制

- 颜色变量集中管理
- 组件版本化
- 向后兼容性考虑

### 文档维护

- 及时更新设计规范
- 记录设计决策
- 提供使用示例

### 工具和资源

**设计工具：**
- Figma 设计系统
- 颜色选择器
- 间距测量工具

**开发工具：**
- CSS 预处理器
- 组件库工具
- 自动化测试