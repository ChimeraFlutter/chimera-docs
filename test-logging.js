// 测试日志功能的简单脚本
// 这个脚本可以在浏览器控制台中运行来测试日志功能

// 模拟不同类型的日志
console.log('这是一条普通日志');
console.info('这是一条信息日志');
console.warn('这是一条警告日志');
console.error('这是一条错误日志');
console.debug('这是一条调试日志');

// 测试对象日志
console.log('测试对象日志:', {
  message: 'Hello World',
  timestamp: new Date().toISOString(),
  data: { id: 1, name: 'Test' }
});

// 测试错误日志
try {
  throw new Error('这是一个测试错误');
} catch (error) {
  console.error('捕获到错误:', error);
}

// 如果日志系统已加载，测试其 API
if (typeof window !== 'undefined' && window.log) {
  window.log.info('Test', '测试日志系统 API');
  window.log.warn('Test', '这是一条警告日志', { test: true });
  window.log.error('Test', '这是一条错误日志', {
    errorCode: 'TEST_ERROR',
    details: '这是测试详情'
  });
}

console.log('日志测试完成！使用 Ctrl+L (或 Cmd+L) 打开日志查看器查看结果。');