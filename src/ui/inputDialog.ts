/**
 * 自定义弹窗组件
 * 用于替换在 Tauri 环境下不工作的 window.prompt() 和 window.confirm()
 */

export async function showInputDialog(message: string, defaultValue: string = ""): Promise<string | null> {
  return new Promise((resolve) => {
    // 创建遮罩层
    const overlay = document.createElement("div");
    overlay.className = "input-dialog-overlay";
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background-color: rgba(20, 26, 38, 0.6);
      display: flex;
      justify-content: center;
      align-items: center;
      z-index: 10000;
      animation: fadeIn 0.2s ease-out;
    `;

    // 创建对话框容器
    const dialog = document.createElement("div");
    dialog.className = "input-dialog";
    dialog.style.cssText = `
      background: #232736;
      padding: 24px;
      border-radius: 10px;
      box-shadow: 0 18px 36px rgba(0, 0, 0, 0.45), 0 1px 0 rgba(255, 255, 255, 0.04) inset;
      min-width: 320px;
      max-width: 480px;
      width: 90%;
      border: 1px solid rgba(69, 84, 120, 0.82);
      animation: slideUp 0.2s ease-out;
    `;

    // 创建消息文本
    const messageEl = document.createElement("div");
    messageEl.className = "input-dialog-message";
    messageEl.textContent = message;
    messageEl.style.cssText = `
      margin-bottom: 16px;
      font-size: 15px;
      color: #dbe3ff;
      font-weight: 500;
      line-height: 1.4;
    `;

    // 创建输入框容器
    const inputContainer = document.createElement("div");
    inputContainer.className = "input-dialog-input-container";
    inputContainer.style.cssText = `
      margin-bottom: 20px;
      position: relative;
    `;

    // 创建输入框
    const input = document.createElement("input");
    input.type = "text";
    input.value = defaultValue;
    input.className = "input-dialog-input";
    input.style.cssText = `
      width: 100%;
      padding: 12px 16px;
      border: 2px solid #2f3547;
      border-radius: 8px;
      font-size: 14px;
      font-family: "Inter", "Segoe UI", "Noto Sans SC", system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
      box-sizing: border-box;
      outline: none;
      transition: all 0.2s ease;
      background-color: #1e1e1e;
      color: #d4d4d4;
    `;

    // 输入框焦点效果
    input.addEventListener("focus", () => {
      input.style.borderColor = "#33406a";
      input.style.backgroundColor = "#202330";
      input.style.boxShadow = "0 0 0 2px rgba(128, 164, 255, 0.2)";
    });

    input.addEventListener("blur", () => {
      input.style.borderColor = "#2f3547";
      input.style.backgroundColor = "#1e1e1e";
      input.style.boxShadow = "none";
    });

    inputContainer.appendChild(input);

    // 创建按钮容器
    const buttonContainer = document.createElement("div");
    buttonContainer.className = "input-dialog-buttons";
    buttonContainer.style.cssText = `
      display: flex;
      justify-content: flex-end;
      gap: 12px;
    `;

    // 创建取消按钮
    const cancelButton = document.createElement("button");
    cancelButton.textContent = "取消";
    cancelButton.className = "input-dialog-cancel";
    cancelButton.style.cssText = `
      padding: 8px 20px;
      border: 1px solid #2f3547;
      background: transparent;
      border-radius: 8px;
      cursor: pointer;
      font-size: 14px;
      font-weight: 500;
      font-family: "Inter", "Segoe UI", "Noto Sans SC", system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
      color: #a8b2cc;
      transition: all 0.15s ease;
      outline: none;
    `;

    cancelButton.addEventListener("mouseenter", () => {
      cancelButton.style.backgroundColor = "rgba(62, 74, 110, 0.55)";
      cancelButton.style.color = "#dfe7ff";
    });

    cancelButton.addEventListener("mouseleave", () => {
      cancelButton.style.backgroundColor = "transparent";
      cancelButton.style.color = "#a8b2cc";
    });

    cancelButton.addEventListener("click", () => {
      document.body.removeChild(overlay);
      resolve(null);
    });

    // 创建确定按钮
    const confirmButton = document.createElement("button");
    confirmButton.textContent = "确定";
    confirmButton.className = "input-dialog-confirm";
    confirmButton.style.cssText = `
      padding: 8px 20px;
      border: 1px solid #33406a;
      background: #33406a;
      color: #ffffff;
      border-radius: 8px;
      cursor: pointer;
      font-size: 14px;
      font-weight: 500;
      font-family: "Inter", "Segoe UI", "Noto Sans SC", system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
      transition: all 0.15s ease;
      outline: none;
    `;

    confirmButton.addEventListener("mouseenter", () => {
      confirmButton.style.backgroundColor = "#2f3447";
      confirmButton.style.borderColor = "#37425a";
      confirmButton.style.transform = "translateY(-1px)";
      confirmButton.style.boxShadow = "0 4px 6px -1px rgba(0, 0, 0, 0.3)";
    });

    confirmButton.addEventListener("mouseleave", () => {
      confirmButton.style.backgroundColor = "#33406a";
      confirmButton.style.borderColor = "#33406a";
      confirmButton.style.transform = "translateY(0)";
      confirmButton.style.boxShadow = "none";
    });

    confirmButton.addEventListener("click", () => {
      document.body.removeChild(overlay);
      resolve(input.value.trim() || null);
    });

    // 组装对话框
    buttonContainer.appendChild(cancelButton);
    buttonContainer.appendChild(confirmButton);
    dialog.appendChild(messageEl);
    dialog.appendChild(inputContainer);
    dialog.appendChild(buttonContainer);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    // 添加 CSS 动画
    const style = document.createElement("style");
    style.textContent = `
      @keyframes fadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }

      @keyframes slideUp {
        from {
          opacity: 0;
          transform: translateY(20px) scale(0.95);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }
    `;
    document.head.appendChild(style);

    // 添加事件监听
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        document.body.removeChild(overlay);
        resolve(null);
      }
    });

    // ESC 键关闭
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        document.body.removeChild(overlay);
        resolve(null);
        document.removeEventListener("keydown", handleEsc);
        document.head.removeChild(style);
      }
    };
    document.addEventListener("keydown", handleEsc);

    // Enter 键确认
    const handleEnter = (event: KeyboardEvent) => {
      if (event.key === "Enter") {
        document.body.removeChild(overlay);
        resolve(input.value.trim() || null);
        document.removeEventListener("keydown", handleEnter);
        document.removeEventListener("keydown", handleEsc);
        document.head.removeChild(style);
      }
    };
    document.addEventListener("keydown", handleEnter);

    // 自动聚焦到输入框
    setTimeout(() => {
      input.focus();
      input.select();
    }, 100);
  });
}

/**
 * 自定义确认弹窗组件
 * 用于替换在 Tauri 环境下需要更好样式的 window.confirm()
 */
export async function showConfirmDialog(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    // 创建遮罩层
    const overlay = document.createElement("div");
    overlay.className = "confirm-dialog-overlay";
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background-color: rgba(20, 26, 38, 0.6);
      display: flex;
      justify-content: center;
      align-items: center;
      z-index: 10000;
      animation: fadeIn 0.2s ease-out;
    `;

    // 创建对话框容器
    const dialog = document.createElement("div");
    dialog.className = "confirm-dialog";
    dialog.style.cssText = `
      background: #232736;
      padding: 24px;
      border-radius: 10px;
      box-shadow: 0 18px 36px rgba(0, 0, 0, 0.45), 0 1px 0 rgba(255, 255, 255, 0.04) inset;
      min-width: 320px;
      max-width: 480px;
      width: 90%;
      border: 1px solid rgba(69, 84, 120, 0.82);
      animation: slideUp 0.2s ease-out;
    `;

    // 创建消息文本
    const messageEl = document.createElement("div");
    messageEl.className = "confirm-dialog-message";
    messageEl.textContent = message;
    messageEl.style.cssText = `
      margin-bottom: 20px;
      font-size: 15px;
      color: #dbe3ff;
      font-weight: 500;
      line-height: 1.4;
    `;

    // 创建按钮容器
    const buttonContainer = document.createElement("div");
    buttonContainer.className = "confirm-dialog-buttons";
    buttonContainer.style.cssText = `
      display: flex;
      justify-content: flex-end;
      gap: 12px;
    `;

    // 创建取消按钮
    const cancelButton = document.createElement("button");
    cancelButton.textContent = "取消";
    cancelButton.className = "confirm-dialog-cancel";
    cancelButton.style.cssText = `
      padding: 8px 20px;
      border: 1px solid #2f3547;
      background: transparent;
      border-radius: 8px;
      cursor: pointer;
      font-size: 14px;
      font-weight: 500;
      font-family: "Inter", "Segoe UI", "Noto Sans SC", system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
      color: #a8b2cc;
      transition: all 0.15s ease;
      outline: none;
    `;

    cancelButton.addEventListener("mouseenter", () => {
      cancelButton.style.backgroundColor = "rgba(62, 74, 110, 0.55)";
      cancelButton.style.color = "#dfe7ff";
    });

    cancelButton.addEventListener("mouseleave", () => {
      cancelButton.style.backgroundColor = "transparent";
      cancelButton.style.color = "#a8b2cc";
    });

    cancelButton.addEventListener("click", () => {
      document.body.removeChild(overlay);
      resolve(false);
    });

    // 创建确定按钮
    const confirmButton = document.createElement("button");
    confirmButton.textContent = "确定";
    confirmButton.className = "confirm-dialog-confirm";
    confirmButton.style.cssText = `
      padding: 8px 20px;
      border: 1px solid #33406a;
      background: #33406a;
      color: #ffffff;
      border-radius: 8px;
      cursor: pointer;
      font-size: 14px;
      font-weight: 500;
      font-family: "Inter", "Segoe UI", "Noto Sans SC", system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
      transition: all 0.15s ease;
      outline: none;
    `;

    confirmButton.addEventListener("mouseenter", () => {
      confirmButton.style.backgroundColor = "#2f3447";
      confirmButton.style.borderColor = "#37425a";
      confirmButton.style.transform = "translateY(-1px)";
      confirmButton.style.boxShadow = "0 4px 6px -1px rgba(0, 0, 0, 0.3)";
    });

    confirmButton.addEventListener("mouseleave", () => {
      confirmButton.style.backgroundColor = "#33406a";
      confirmButton.style.borderColor = "#33406a";
      confirmButton.style.transform = "translateY(0)";
      confirmButton.style.boxShadow = "none";
    });

    confirmButton.addEventListener("click", () => {
      document.body.removeChild(overlay);
      resolve(true);
    });

    // 组装对话框
    buttonContainer.appendChild(cancelButton);
    buttonContainer.appendChild(confirmButton);
    dialog.appendChild(messageEl);
    dialog.appendChild(buttonContainer);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    // 添加 CSS 动画
    const style = document.createElement("style");
    style.textContent = `
      @keyframes fadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }

      @keyframes slideUp {
        from {
          opacity: 0;
          transform: translateY(20px) scale(0.95);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }
    `;
    document.head.appendChild(style);

    // 添加事件监听
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        document.body.removeChild(overlay);
        resolve(false);
      }
    });

    // ESC 键关闭
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        document.body.removeChild(overlay);
        resolve(false);
        document.removeEventListener("keydown", handleEsc);
        document.head.removeChild(style);
      }
    };
    document.addEventListener("keydown", handleEsc);

    // Enter 键确认
    const handleEnter = (event: KeyboardEvent) => {
      if (event.key === "Enter") {
        document.body.removeChild(overlay);
        resolve(true);
        document.removeEventListener("keydown", handleEnter);
        document.removeEventListener("keydown", handleEsc);
        document.head.removeChild(style);
      }
    };
    document.addEventListener("keydown", handleEnter);

    // 自动聚焦到确定按钮
    setTimeout(() => {
      confirmButton.focus();
    }, 100);
  });
}