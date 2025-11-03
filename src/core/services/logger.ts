/**
 * 日志服务模块
 * 提供前端日志记录和管理功能
 */

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
}

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  category: string;
  message: string;
  data?: any;
}

class Logger {
  private logs: LogEntry[] = [];
  private maxLogs = 1000; // 最多保存1000条日志
  private listeners: ((logs: LogEntry[]) => void)[] = [];

  constructor() {
    // 初始化时重写 console 方法来捕获前端日志
    this.interceptConsole();
  }

  private interceptConsole() {
    const originalConsole = {
      log: console.log,
      info: console.info,
      warn: console.warn,
      error: console.error,
      debug: console.debug,
    };

    console.log = (...args: any[]) => {
      originalConsole.log(...args);
      this.addLog(LogLevel.INFO, 'Console', args.join(' '));
    };

    console.info = (...args: any[]) => {
      originalConsole.info(...args);
      this.addLog(LogLevel.INFO, 'Console', args.join(' '));
    };

    console.warn = (...args: any[]) => {
      originalConsole.warn(...args);
      this.addLog(LogLevel.WARN, 'Console', args.join(' '));
    };

    console.error = (...args: any[]) => {
      originalConsole.error(...args);
      this.addLog(LogLevel.ERROR, 'Console', args.join(' '));
    };

    console.debug = (...args: any[]) => {
      originalConsole.debug(...args);
      this.addLog(LogLevel.DEBUG, 'Console', args.join(' '));
    };
  }

  private addLog(level: LogLevel, category: string, message: string, data?: any) {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      category,
      message,
      data,
    };

    this.logs.push(entry);

    // 保持日志数量在限制内
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(-this.maxLogs);
    }

    // 通知监听器
    this.notifyListeners();

    // 将日志发送到 Rust 后端
    this.sendLogToRust(entry);
  }

  private async sendLogToRust(entry: LogEntry) {
    try {
      // 使用 Tauri invoke API 将日志发送到 Rust 后端
      const { invoke } = await import('@tauri-apps/api/core');

      const logLine = this.formatLogForFile(entry);

      // 调用 Rust 端的日志写入函数
      await invoke('write_log_line', { line: logLine });
    } catch (error) {
      console.error('Failed to send log to Rust:', error);
    }
  }

  private formatLogForFile(entry: LogEntry): string {
    const levelStr = LogLevel[entry.level];
    const dataStr = entry.data ? ` | Data: ${JSON.stringify(entry.data)}` : '';
    return `${entry.timestamp} [${levelStr}] [${entry.category}] ${entry.message}${dataStr}`;
  }

  private notifyListeners() {
    this.listeners.forEach(listener => listener([...this.logs]));
  }

  // 公共 API
  debug(category: string, message: string, data?: any) {
    this.addLog(LogLevel.DEBUG, category, message, data);
  }

  info(category: string, message: string, data?: any) {
    this.addLog(LogLevel.INFO, category, message, data);
  }

  warn(category: string, message: string, data?: any) {
    this.addLog(LogLevel.WARN, category, message, data);
  }

  error(category: string, message: string, data?: any) {
    this.addLog(LogLevel.ERROR, category, message, data);
  }

  getLogs(): LogEntry[] {
    return [...this.logs];
  }

  getLogsByLevel(level: LogLevel): LogEntry[] {
    return this.logs.filter(log => log.level === level);
  }

  getLogsByCategory(category: string): LogEntry[] {
    return this.logs.filter(log => log.category === category);
  }

  clearLogs() {
    this.logs = [];
    this.notifyListeners();
  }

  addListener(listener: (logs: LogEntry[]) => void) {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index > -1) {
        this.listeners.splice(index, 1);
      }
    };
  }

  // 获取日志文件路径
  async getLogFilePath(): Promise<string> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<string>('get_log_file_path_for_frontend');
    } catch (error) {
      console.error('Failed to get log file path:', error);
      return '';
    }
  }

  // 读取日志文件内容
  async readLogFile(): Promise<string> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<string>('read_log_file');
    } catch (error) {
      console.error('Failed to read log file:', error);
      return '读取日志文件失败';
    }
  }

  // 打开日志文件夹
  async openLogFolder(): Promise<void> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_log_folder');
    } catch (error) {
      console.error('Failed to open log folder:', error);
      throw error;
    }
  }
}

// 导出单例实例
export const logger = new Logger();

// 导出便捷方法
export const log = {
  debug: (category: string, message: string, data?: any) => logger.debug(category, message, data),
  info: (category: string, message: string, data?: any) => logger.info(category, message, data),
  warn: (category: string, message: string, data?: any) => logger.warn(category, message, data),
  error: (category: string, message: string, data?: any) => logger.error(category, message, data),
  getLogs: () => logger.getLogs(),
  clearLogs: () => logger.clearLogs(),
  addListener: (listener: (logs: LogEntry[]) => void) => logger.addListener(listener),
  getLogFilePath: () => logger.getLogFilePath(),
  readLogFile: () => logger.readLogFile(),
  openLogFolder: () => logger.openLogFolder(),
};