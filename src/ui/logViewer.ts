/**
 * 日志查看器组件
 * 提供日志查看、过滤和管理功能
 */

import { log, LogLevel, LogEntry } from '../core/services/logger';
import { LogContextMenu, type LogContextMenuDeps } from './logContextMenu';

export class LogViewer {
  private container!: HTMLElement;
  private isVisible = false;
  private logContainer!: HTMLElement;
  private filterContainer!: HTMLElement;
  private levelFilter: LogLevel = LogLevel.DEBUG;
  private searchInput!: HTMLInputElement;
  private refreshButton!: HTMLButtonElement;
  private clearButton!: HTMLButtonElement;
  private exportButton!: HTMLButtonElement;
  private openFolderButton!: HTMLButtonElement;
  private closeButton!: HTMLButtonElement;
  private contextMenu: LogContextMenu | null = null;
  private allLogs: LogEntry[] = []; // 存储所有未过滤的日志

  constructor() {
    this.createLogViewer();
    this.setupEventListeners();
    this.setupLogListener();
  }

  /**
   * 设置依赖项并初始化上下文菜单
   */
  public setDependencies(deps: LogContextMenuDeps) {
    if (!this.contextMenu) {
      this.contextMenu = new LogContextMenu(deps);

      // 如果日志查看器已经可见，重新渲染以绑定事件
      if (this.isVisible) {
        this.refreshLogs();
      }
    }
  }

  private createLogViewer() {
    // 创建主容器
    this.container = document.createElement('div');
    this.container.id = 'log-viewer';
    this.container.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.9);
      display: none;
      z-index: 10000;
      font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
      font-size: 12px;
    `;

    // 创建内容区域
    const content = document.createElement('div');
    content.style.cssText = `
      position: absolute;
      top: 20px;
      left: 20px;
      right: 20px;
      bottom: 20px;
      background: #1e1e1e;
      border-radius: 8px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
    `;

    // 创建头部
    const header = document.createElement('div');
    header.style.cssText = `
      background: #2d2d30;
      color: #ffffff;
      padding: 15px 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #3e3e42;
    `;

    const title = document.createElement('h2');
    title.textContent = '应用日志查看器';
    title.style.cssText = `
      margin: 0;
      font-size: 16px;
      font-weight: 500;
    `;

    const controls = document.createElement('div');
    controls.style.cssText = `
      display: flex;
      gap: 10px;
      align-items: center;
    `;

    this.closeButton = document.createElement('button');
    this.closeButton.textContent = '✕';
    this.closeButton.style.cssText = `
      background: none;
      border: none;
      color: #ffffff;
      font-size: 18px;
      cursor: pointer;
      padding: 5px;
      width: 30px;
      height: 30px;
      border-radius: 4px;
      transition: background-color 0.2s;
    `;
    this.closeButton.onmouseover = () => {
      this.closeButton.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
    };
    this.closeButton.onmouseout = () => {
      this.closeButton.style.backgroundColor = 'transparent';
    };

    controls.appendChild(this.closeButton);
    header.appendChild(title);
    header.appendChild(controls);

    // 创建过滤器区域
    this.filterContainer = document.createElement('div');
    this.filterContainer.style.cssText = `
      background: #252526;
      padding: 15px 20px;
      border-bottom: 1px solid #3e3e42;
      display: flex;
      gap: 15px;
      align-items: center;
      flex-wrap: wrap;
    `;

    // 搜索框
    const searchContainer = document.createElement('div');
    searchContainer.style.cssText = `
      display: flex;
      align-items: center;
      gap: 5px;
      flex: 1;
      min-width: 200px;
    `;

    const searchLabel = document.createElement('label');
    searchLabel.textContent = '搜索:';
    searchLabel.style.cssText = `
      color: #cccccc;
      font-size: 12px;
    `;

    this.searchInput = document.createElement('input');
    this.searchInput.type = 'text';
    this.searchInput.placeholder = '搜索日志内容...';
    this.searchInput.style.cssText = `
      background: #3c3c3c;
      border: 1px solid #555;
      color: #ffffff;
      padding: 6px 10px;
      border-radius: 4px;
      font-size: 12px;
      font-family: inherit;
      flex: 1;
    `;

    searchContainer.appendChild(searchLabel);
    searchContainer.appendChild(this.searchInput);

    // 级别过滤器
    const levelContainer = document.createElement('div');
    levelContainer.style.cssText = `
      display: flex;
      align-items: center;
      gap: 5px;
    `;

    const levelLabel = document.createElement('label');
    levelLabel.textContent = '级别:';
    levelLabel.style.cssText = `
      color: #cccccc;
      font-size: 12px;
    `;

    const levelSelect = document.createElement('select');
    levelSelect.style.cssText = `
      background: #3c3c3c;
      border: 1px solid #555;
      color: #ffffff;
      padding: 6px 10px;
      border-radius: 4px;
      font-size: 12px;
      font-family: inherit;
    `;

    Object.values(LogLevel).forEach((level) => {
      if (typeof level === 'number') {
        const option = document.createElement('option');
        option.value = level.toString();
        option.textContent = LogLevel[level];
        levelSelect.appendChild(option);
      }
    });

    levelSelect.value = this.levelFilter.toString();
    levelSelect.onchange = () => {
      this.levelFilter = parseInt(levelSelect.value) as LogLevel;
      this.refreshLogs();
    };

    levelContainer.appendChild(levelLabel);
    levelContainer.appendChild(levelSelect);

    // 操作按钮
    const buttonContainer = document.createElement('div');
    buttonContainer.style.cssText = `
      display: flex;
      gap: 8px;
    `;

    this.refreshButton = this.createButton('刷新', () => this.refreshLogs());
    this.clearButton = this.createButton('清空', () => this.clearLogs());
    this.exportButton = this.createButton('导出', () => this.exportLogs());
    this.openFolderButton = this.createButton('打开文件夹', () => this.openLogFolder());

    buttonContainer.appendChild(this.refreshButton);
    buttonContainer.appendChild(this.clearButton);
    buttonContainer.appendChild(this.exportButton);
    buttonContainer.appendChild(this.openFolderButton);

    this.filterContainer.appendChild(searchContainer);
    this.filterContainer.appendChild(levelContainer);
    this.filterContainer.appendChild(buttonContainer);

    // 创建日志容器
    this.logContainer = document.createElement('div');
    this.logContainer.style.cssText = `
      flex: 1;
      overflow-y: auto;
      padding: 10px;
      background: #1e1e1e;
    `;

    content.appendChild(header);
    content.appendChild(this.filterContainer);
    content.appendChild(this.logContainer);
    this.container.appendChild(content);
    document.body.appendChild(this.container);
  }

  private createButton(text: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.textContent = text;
    button.style.cssText = `
      background: #0e639c;
      border: none;
      color: #ffffff;
      padding: 6px 12px;
      border-radius: 4px;
      font-size: 12px;
      cursor: pointer;
      transition: background-color 0.2s;
      white-space: nowrap;
    `;
    button.onmouseover = () => {
      button.style.backgroundColor = '#1177bb';
    };
    button.onmouseout = () => {
      button.style.backgroundColor = '#0e639c';
    };
    button.onclick = onClick;
    return button;
  }

  private setupEventListeners() {
    // 关闭按钮
    this.closeButton.onclick = () => this.hide();

    // 搜索功能
    this.searchInput.oninput = () => this.refreshLogs();

    // 点击背景关闭
    this.container.onclick = (e) => {
      if (e.target === this.container) {
        this.hide();
      }
    };

    // 键盘快捷键
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isVisible) {
        this.hide();
      }
      // Ctrl/Cmd + L 打开日志查看器
      if ((e.ctrlKey || e.metaKey) && e.key === 'l') {
        e.preventDefault();
        this.toggle();
      }
    });
  }

  private setupLogListener() {
    log.addListener(() => {
      if (this.isVisible) {
        this.refreshLogs();
      }
    });
  }

  private refreshLogs() {
    this.allLogs = log.getLogs(); // 保存所有日志
    const filteredLogs = this.filterLogs(this.allLogs);
    this.renderLogs(filteredLogs);
  }

  private filterLogs(logs: LogEntry[]): LogEntry[] {
    const searchTerm = this.searchInput.value.toLowerCase();

    return logs.filter(log => {
      // 级别过滤
      if (log.level < this.levelFilter) {
        return false;
      }

      // 搜索过滤
      if (searchTerm) {
        const searchText = `${log.category} ${log.message}`.toLowerCase();
        return searchText.includes(searchTerm);
      }

      return true;
    });
  }

  private renderLogs(logs: LogEntry[]) {
    this.logContainer.innerHTML = '';

    if (logs.length === 0) {
      const noLogs = document.createElement('div');
      noLogs.textContent = '没有符合条件的日志';
      noLogs.style.cssText = `
        color: #888888;
        text-align: center;
        padding: 50px;
        font-style: italic;
      `;
      this.logContainer.appendChild(noLogs);
      return;
    }

    logs.forEach(log => {
      // 找到该日志在全部日志中的索引（对应文件中的行号）
      const lineNumber = this.allLogs.indexOf(log);
      const logEntry = this.createLogEntry(log, lineNumber);
      this.logContainer.appendChild(logEntry);
    });

    // 滚动到底部
    this.logContainer.scrollTop = this.logContainer.scrollHeight;
  }

  private createLogEntry(log: LogEntry, lineNumber: number): HTMLElement {
    const entry = document.createElement('div');
    entry.dataset.lineNumber = lineNumber.toString(); // 添加行号属性
    entry.style.cssText = `
      padding: 8px 12px;
      border-bottom: 1px solid #333;
      font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
      font-size: 11px;
      line-height: 1.4;
      cursor: context-menu;
    `;

    const timestamp = document.createElement('span');
    timestamp.textContent = new Date(log.timestamp).toLocaleString();
    timestamp.style.cssText = `
      color: #888888;
      margin-right: 10px;
    `;

    const level = document.createElement('span');
    level.textContent = `[${LogLevel[log.level]}]`;
    const levelColor = this.getLevelColor(log.level);
    level.style.cssText = `
      color: ${levelColor};
      font-weight: bold;
      margin-right: 10px;
      min-width: 60px;
    `;

    const category = document.createElement('span');
    category.textContent = `[${log.category}]`;
    category.style.cssText = `
      color: #4ec9b0;
      margin-right: 10px;
      min-width: 100px;
    `;

    const message = document.createElement('span');
    message.textContent = log.message;
    message.style.cssText = `
      color: #cccccc;
      word-break: break-word;
    `;

    entry.appendChild(timestamp);
    entry.appendChild(level);
    entry.appendChild(category);
    entry.appendChild(message);

    // 如果有数据，添加数据展示
    if (log.data) {
      const dataContainer = document.createElement('div');
      dataContainer.style.cssText = `
        margin-top: 5px;
        margin-left: 20px;
        color: #888888;
        font-size: 10px;
        background: #2a2a2a;
        padding: 5px 8px;
        border-radius: 3px;
        border-left: 3px solid ${levelColor};
      `;
      dataContainer.textContent = JSON.stringify(log.data, null, 2);
      entry.appendChild(dataContainer);
    }

    // 添加右键菜单事件监听
    entry.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (this.contextMenu) {
        this.contextMenu.open(lineNumber, event as MouseEvent);
      }
    });

    return entry;
  }

  private getLevelColor(level: LogLevel): string {
    switch (level) {
      case LogLevel.DEBUG: return '#888888';
      case LogLevel.INFO: return '#4ec9b0';
      case LogLevel.WARN: return '#ce9178';
      case LogLevel.ERROR: return '#f44747';
      default: return '#cccccc';
    }
  }

  private clearLogs() {
    log.clearLogs();
    this.refreshLogs();
  }

  private async exportLogs() {
    try {
      const logs = log.getLogs();
      const logText = logs.map(log => {
        const dataStr = log.data ? ` | ${JSON.stringify(log.data)}` : '';
        return `${log.timestamp} [${LogLevel[log.level]}] [${log.category}] ${log.message}${dataStr}`;
      }).join('\n');

      const blob = new Blob([logText], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `app-logs-${new Date().toISOString().split('T')[0]}.log`;
      a.click();
      URL.revokeObjectURL(url);

      log.info('LogViewer', '日志已导出');
    } catch (error) {
      log.error('LogViewer', '导出日志失败', error);
    }
  }

  private async openLogFolder() {
    try {
      await log.openLogFolder();
      log.info('LogViewer', '日志文件夹已打开');
    } catch (error) {
      log.error('LogViewer', '打开日志文件夹失败', error);
    }
  }

  public show() {
    this.isVisible = true;
    this.container.style.display = 'block';
    this.refreshLogs();
    this.searchInput.focus();
  }

  public hide() {
    this.isVisible = false;
    this.container.style.display = 'none';
  }

  public toggle() {
    if (this.isVisible) {
      this.hide();
    } else {
      this.show();
    }
  }
}

// 创建全局实例
export const logViewer = new LogViewer();

// 导出便捷方法
export const showLogViewer = () => logViewer.show();
export const hideLogViewer = () => logViewer.hide();
export const toggleLogViewer = () => logViewer.toggle();