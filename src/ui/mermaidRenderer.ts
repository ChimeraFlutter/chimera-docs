import type { Notification } from "./notification";
import type { FsEntry, ViewerState, MermaidPreviewResponse } from "../core/types";
import type { TabManager } from "./tabs/TabManager";
import { invoke } from "@tauri-apps/api/core";

interface AIConfig {
  enabled: boolean;
  pythonPath: string;
  controllerWorkspace: string;
  timeout: number;
  retryCount: number;
}

interface AIFixResult {
  success: boolean;
  fixedContent?: string;
  errorMessage?: string;
}

export class MermaidRenderer {
  private loadFailed = false;
  private imageMenu: HTMLDivElement | null = null;
  private imageMenuButton: HTMLButtonElement | null = null;
  private imageMenuVisible = false;
  private imageMenuSvg: string | null = null;
  private currentFilePath: string | null = null;
  private currentWorkspaceRoot: string | null = null;
  private currentProjectName: string | null = null;
  private renderDebounceTimer: number | null = null;
  private renderQueue: Set<HTMLElement> = new Set();
  private aiConfig: AIConfig | null = null;
  private handleImageMenuPointerDown = (event: PointerEvent) => {
    if (!this.imageMenu || !this.imageMenuVisible) {
      return;
    }
    if (this.imageMenu.contains(event.target as Node)) {
      return;
    }
    this.hideImageMenu();
  };
  private handleImageMenuKeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      this.hideImageMenu();
    }
  };
  private handleImageMenuBlur = () => {
    this.hideImageMenu();
  };
  private handleImageMenuResize = () => {
    this.hideImageMenu();
  };
  private handleImageMenuScroll = () => {
    this.hideImageMenu();
  };

  constructor(
    private notify: Notification,
    private tabManager?: TabManager,
  ) {}

  setTabManager(tabManager: TabManager) {
    this.tabManager = tabManager;
  }

  setCurrentFilePath(path: string | null) {
    this.currentFilePath = path;
  }

  setWorkspaceInfo(workspaceRoot: string | null, projectName: string | null) {
    this.currentWorkspaceRoot = workspaceRoot;
    this.currentProjectName = projectName;
  }

  private async loadAIConfig(): Promise<AIConfig | null> {
    try {
      this.aiConfig = await invoke<AIConfig>("get_ai_config");
      return this.aiConfig;
    } catch (error) {
      console.error("加载AI配置失败:", error);
      this.aiConfig = null;
      return null;
    }
  }

  private isAIEnabled(): boolean {
    return this.aiConfig?.enabled ?? false;
  }

  destroy() {
    // 清理防抖定时器
    if (this.renderDebounceTimer !== null) {
      clearTimeout(this.renderDebounceTimer);
      this.renderDebounceTimer = null;
    }

    // 清理渲染队列
    this.renderQueue.clear();

    // 清理右键菜单
    this.hideImageMenu();
    this.imageMenu = null;
    this.imageMenuButton = null;
    this.imageMenuSvg = null;
  }

  async render(container: HTMLElement) {
    // 清除之前的防抖定时器
    if (this.renderDebounceTimer !== null) {
      clearTimeout(this.renderDebounceTimer);
    }

    const blocks = Array.from(container.querySelectorAll<HTMLElement>("pre[data-mermaid]"));
    if (blocks.length === 0) {
      return;
    }

    const wrappers = blocks.map((block) => this.prepareWrapper(block));
    const renderable = wrappers.filter((wrapper) => (wrapper.dataset.source ?? "").trim().length > 0);
    if (renderable.length === 0) {
      return;
    }

    // 将需要渲染的元素添加到队列
    for (const wrapper of renderable) {
      this.renderQueue.add(wrapper);
    }

    // 防抖渲染：等待 300ms 后执行实际渲染
    this.renderDebounceTimer = window.setTimeout(async () => {
      await this.processRenderQueue();
      this.renderDebounceTimer = null;
    }, 300);
  }

  private async ensureMermaid(): Promise<boolean> {
    // 首先尝试使用 Tauri shell 插件检查 mmdc
    try {
      const available = await invoke<boolean>("check_mmdc_with_shell");
      if (available) {
        console.log("✅ mmdc 通过 Tauri shell 插件可用");
        return true;
      }
    } catch (error) {
      console.warn("Tauri shell 插件检查失败，回退到传统检查:", error);
    }

    // 回退到传统的 PATH 检查
    try {
      await invoke<boolean>("check_mmdc_available");
      console.log("✅ mmdc 通过传统 PATH 检查可用");
      return true;
    } catch (error) {
      console.error("mmdc 不可用", error);
      return false;
    }
  }

  private showLoadErrorOnce() {
    if (this.loadFailed) {
      return;
    }
    this.loadFailed = true;
    this.notify.show("Mermaid 渲染工具不可用，请查看图表区域获取安装指导");
  }

  private getMmdcInstallHelp(): string {
    return `未找到 mmdc 命令（Mermaid 渲染工具）

请选择以下方式之一安装：

1️⃣ 使用 npm（推荐）：
   npm install -g @mermaid-js/mermaid-cli

2️⃣ 使用 Homebrew（macOS）：
   brew install mermaid-cli

3️⃣ 使用 yarn：
   yarn global add @mermaid-js/mermaid-cli

🔧 高级选项：
• 如果已安装但应用无法找到，可以手动指定 mmdc 路径
• 点击下方"手动配置路径"按钮设置自定义路径

安装后请重启应用，或点击"重试"按钮重新尝试渲染。`;
  }

  private getRenderErrorHelp(errorMessage: string, _source: string): string {
    // 分析错误类型并提供针对性建议
    if (errorMessage.includes("未找到 mmdc 命令") || errorMessage.includes("No such file or directory")) {
      return this.getMmdcInstallHelp();
    }

    if (errorMessage.includes("Could not find Chrome") || errorMessage.includes("puppeteer") && errorMessage.includes("install")) {
      return `Mermaid 渲染失败：缺少 Chrome 浏览器

mmdc 需要 Chrome/Chromium 来渲染图表，当前系统未找到可用的 Chrome。

💡 解决方案：

1️⃣ 安装 Chrome（推荐）：
   • 下载 Chrome：https://www.google.com/chrome/
   • 安装后重启应用

2️⃣ 或者通过 puppeteer 安装无头浏览器：
   npx puppeteer browsers install chrome-headless

3️⃣ 或者使用已安装的 Chrome 路径：
   CHROME_PATH=/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome mmdc -i input.mmd -o output.svg

安装 Chrome 后重启应用即可正常渲染。`;
    }

    if (errorMessage.includes("Node.js 环境缺失") || errorMessage.includes("node: No such file or directory")) {
      return `Node.js 环境缺失

错误详情：${errorMessage}

💡 mmdc 是基于 Node.js 的工具，需要 Node.js 环境才能运行。

解决方案：
1️⃣ 安装 Node.js（推荐）：
   • 官网下载：https://nodejs.org/
   • 选择 LTS 版本（推荐 v18 或 v20）

2️⃣ 使用包管理器安装：
   • macOS：brew install node
   • Ubuntu：sudo apt install nodejs npm
   • Windows：下载并安装 .msi 文件

3️⃣ 使用版本管理器：
   • nvm：nvm install node
   • fnm：fnm install node

安装完成后请重启应用，然后点击"重试"重新渲染。`;
    }

    if (errorMessage.includes("权限") || errorMessage.includes("permission") || errorMessage.includes("Permission denied")) {
      return `Mermaid 渲染权限错误

错误详情：${errorMessage}

解决方案：
1️⃣ 确保已安装 @mermaid-js/mermaid-cli
2️⃣ 尝试重新安装：npm install -g @mermaid-js/mermaid-cli --force
3️⃣ 检查文件权限：chmod +x $(which mmdc)
4️⃣ 重启应用后重试

💡 如果问题持续存在，可能是系统权限限制。`;
    }

    if (errorMessage.includes("语法") || errorMessage.includes("syntax") || errorMessage.includes("Parse error")) {
      return `Mermaid 语法错误

错误详情：${errorMessage}

常见问题：
1️⃣ 检查图表语法是否正确
2️⃣ 确保所有节点和连接定义完整
3️⃣ 检查是否有未闭合的括号或引号
4️⃣ 查看官方文档：https://mermaid.js.org/

💡 请修正语法后点击"重试"重新渲染。`;
    }

    // 通用错误处理
    return `Mermaid 渲染失败

错误详情：${errorMessage}

建议解决方案：
1️⃣ 检查 Mermaid 代码语法
2️⃣ 确保网络连接正常（某些图表需要）
3️⃣ 尝试简化图表复杂度
4️⃣ 点击"重试"重新渲染
5️⃣ 重启应用

如需技术支持，请提供上述错误详情。`;
  }

  private prepareWrapper(block: HTMLElement) {
    const wrapper = document.createElement("div");
    wrapper.className = "mermaid-wrapper";
    const source = block.textContent?.trim() ?? "";
    if (source) {
      wrapper.dataset.source = source;
    }
    block.replaceWith(wrapper);

    if (!source) {
      this.showError(wrapper, "Mermaid 内容为空");
    }

    return wrapper;
  }

  private async renderWithApi(wrapper: HTMLElement) {
    const source = wrapper.dataset.source ?? "";
    if (!source) {
      return;
    }

    wrapper.innerHTML = "";
    wrapper.classList.add("mermaid-rendering");

    // 优先尝试加载已存在的 SVG 文件（对于 .mmd 文件）
    if (this.currentFilePath && this.currentFilePath.endsWith('.mmd')) {
      try {
        const svgPath = this.currentFilePath.replace(/\.mmd$/, '.svg');
        console.log(`尝试加载已存在的 SVG 文件: ${svgPath}`);
        const svgContent = await invoke<string>("read_file", { path: svgPath });

        if (svgContent && svgContent.trim().length > 0) {
          wrapper.classList.remove("mermaid-rendering");
          const image = this.createImageNode(svgContent);
          wrapper.appendChild(image);
          console.log(`✅ 成功加载现有 SVG 文件: ${svgPath}`);
          this.notify.show("已加载现有 SVG 文件");
          return;
        }
      } catch (error) {
        // SVG 文件不存在或读取失败，继续使用 mmdc 渲染
        console.log(`SVG 文件不存在或读取失败，将使用 mmdc 渲染:`, error);
      }
    }

    try {
      const result = await invoke<MermaidPreviewResponse>("render_mermaid_from_content", {
        content: source,
        filePath: this.currentFilePath,
        workspaceRoot: this.currentWorkspaceRoot,
      });
      wrapper.classList.remove("mermaid-rendering");
      const image = this.createImageNode(result.svg);
      wrapper.appendChild(image);

      // 如果是从缓存加载的，显示提示
      if (result.fromCache) {
        this.notify.show("Mermaid 图表已从缓存加载");
      }
    } catch (error) {
      wrapper.classList.remove("mermaid-rendering");
      console.error("Mermaid 渲染失败", error);
      const errorMessage = typeof error === "string" ? error : (error as Error).message ?? "未知错误";
      this.showError(wrapper, this.getRenderErrorHelp(errorMessage, source), () => {
        void this.retryWrapper(wrapper);
      }, source);
      this.notify.show(`Mermaid 渲染失败: ${errorMessage}`);
    }
  }

  private async processRenderQueue() {
    if (this.renderQueue.size === 0) {
      return;
    }

    const wrappers = Array.from(this.renderQueue);
    this.renderQueue.clear();

    let mmdcAvailable: boolean;
    try {
      mmdcAvailable = await this.ensureMermaid();
    } catch (error) {
      console.error("检查 mmdc 可用性失败", error);
      mmdcAvailable = false;
    }

    if (!mmdcAvailable) {
      this.showLoadErrorOnce();
      for (const wrapper of wrappers) {
        this.showError(wrapper, this.getMmdcInstallHelp(), () => {
          void this.retryWrapper(wrapper);
        });
      }
      return;
    }

    // 批量渲染所有图表
    await this.renderBatch(wrappers);
  }

  private async renderBatch(wrappers: HTMLElement[]) {
    // 并行渲染所有图表以提高性能，但限制并发数量以避免资源过度消耗
    const batchSize = 5; // 每批最多处理 5 个图表
    const batches: HTMLElement[][] = [];

    for (let i = 0; i < wrappers.length; i += batchSize) {
      batches.push(wrappers.slice(i, i + batchSize));
    }

    for (const batch of batches) {
      const renderPromises = batch.map(wrapper => this.renderWithApi(wrapper));
      await Promise.allSettled(renderPromises);

      // 在批次之间添加小延迟以减少系统负载
      if (batches.indexOf(batch) < batches.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    }
  }

  private async retryWrapper(wrapper: HTMLElement) {
    wrapper.innerHTML = "";
    wrapper.classList.remove("mermaid-rendering");
    wrapper.classList.remove("mermaid-error-state");
    wrapper.classList.add("mermaid-rendering");

    let mmdcAvailable: boolean;
    try {
      mmdcAvailable = await this.ensureMermaid();
    } catch (error) {
      console.error("检查 mmdc 可用性失败", error);
      mmdcAvailable = false;
    }

    if (!mmdcAvailable) {
      this.showLoadErrorOnce();
      this.showError(wrapper, "未检测到 mmdc 命令。请先安装 @mermaid-js/mermaid-cli（npm install -g @mermaid-js/mermaid-cli）。", () => {
        void this.retryWrapper(wrapper);
      });
      return;
    }

    await this.renderWithApi(wrapper);
  }

  private async showError(wrapper: HTMLElement, message: string, retry?: () => void, mermaidSource?: string) {
    wrapper.classList.remove("mermaid-rendering");
    wrapper.classList.add("mermaid-error-state");
    wrapper.innerHTML = "";

    // 确保AI配置已加载
    if (!this.aiConfig) {
      await this.loadAIConfig();
    }

    const container = document.createElement("div");
    container.className = "mermaid-error";

    const text = document.createElement("p");
    text.textContent = message;
    container.appendChild(text);

    // 检查是否是 mmdc 相关错误
    const isMmdcError = message.includes("mmdc") || message.includes("Mermaid 渲染工具");

    if (retry || this.isAIEnabled() || isMmdcError) {
      const actions = document.createElement("div");
      actions.className = "mermaid-error-actions";

      // 重试按钮
      if (retry) {
        const retryButton = document.createElement("button");
        retryButton.type = "button";
        retryButton.className = "mermaid-retry-btn";
        retryButton.textContent = "重试渲染";
        retryButton.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          void retry();
        });
        actions.appendChild(retryButton);
      }

      // 手动配置路径按钮（仅针对 mmdc 错误）
      if (isMmdcError) {
        const configButton = document.createElement("button");
        configButton.type = "button";
        configButton.className = "mermaid-config-btn";
        configButton.textContent = "手动配置路径";
        configButton.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          void this.showMmdcPathConfig(wrapper);
        });
        actions.appendChild(configButton);
      }

      // AI修复按钮
      if (this.isAIEnabled() && mermaidSource && this.currentWorkspaceRoot && this.currentProjectName) {
        const aiFixButton = document.createElement("button");
        aiFixButton.type = "button";
        aiFixButton.className = "mermaid-ai-fix-btn";
        aiFixButton.textContent = "AI修复";
        aiFixButton.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          void this.fixMermaidWithAI(wrapper, mermaidSource, message);
        });
        actions.appendChild(aiFixButton);
      }

      container.appendChild(actions);
    }

    wrapper.appendChild(container);
  }

  private createImageNode(svg: string) {
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const img = document.createElement("img");
    img.className = "mermaid-diagram";
    img.alt = "Mermaid 图表";
    img.src = url;
    img.addEventListener(
      "load",
      () => {
        URL.revokeObjectURL(url);
      },
      { once: true },
    );
    img.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.showImageContextMenu(event, svg);
    });
    img.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.handleImageDoubleClick(svg);
    });
    return img;
  }

  private showImageContextMenu(event: MouseEvent, svg: string) {
    const menu = this.ensureImageMenu();
    this.hideImageMenu();
    this.imageMenuSvg = svg;
    this.imageMenuVisible = true;
    menu.hidden = false;
    menu.dataset.visible = "true";
    menu.setAttribute("aria-hidden", "false");
    menu.style.visibility = "hidden";
    const { innerWidth, innerHeight } = window;
    const margin = 8;
    let posX = event.clientX;
    let posY = event.clientY;
    const rect = menu.getBoundingClientRect();
    if (posX + rect.width + margin > innerWidth) {
      posX = Math.max(margin, innerWidth - rect.width - margin);
    }
    if (posY + rect.height + margin > innerHeight) {
      posY = Math.max(margin, innerHeight - rect.height - margin);
    }
    menu.style.left = `${posX}px`;
    menu.style.top = `${posY}px`;
    menu.style.visibility = "visible";
    window.requestAnimationFrame(() => {
      this.imageMenuButton?.focus();
    });
    document.addEventListener("pointerdown", this.handleImageMenuPointerDown, true);
    document.addEventListener("keydown", this.handleImageMenuKeydown);
    window.addEventListener("blur", this.handleImageMenuBlur);
    window.addEventListener("resize", this.handleImageMenuResize);
    window.addEventListener("scroll", this.handleImageMenuScroll, true);
  }

  private ensureImageMenu() {
    if (this.imageMenu && this.imageMenuButton) {
      return this.imageMenu;
    }
    const element = document.createElement("div");
    element.className = "mermaid-context-menu";
    element.setAttribute("role", "menu");
    element.hidden = true;
    element.dataset.visible = "false";
    element.setAttribute("aria-hidden", "true");
    element.innerHTML = `
      <button type="button" class="mermaid-context-item" data-action="open-tab" role="menuitem">
        在新标签页中打开图像
      </button>
    `;
    element.addEventListener("pointerdown", (menuEvent) => {
      menuEvent.stopPropagation();
    });
    element.addEventListener("contextmenu", (menuEvent) => {
      menuEvent.preventDefault();
    });
    document.body.appendChild(element);
    const button = element.querySelector<HTMLButtonElement>('[data-action="open-tab"]');
    if (!button) {
      throw new Error("未能初始化 Mermaid 图表上下文菜单");
    }
    button.addEventListener("click", async () => {
      if (this.imageMenuSvg) {
        if (this.tabManager) {
          await this.openImageInEditorTab(this.imageMenuSvg);
        } else {
          this.openImageInNewTab(this.imageMenuSvg);
        }
      }
      this.hideImageMenu();
    });
    this.imageMenu = element;
    this.imageMenuButton = button;
    return element;
  }

  private hideImageMenu() {
    if (!this.imageMenu || !this.imageMenuVisible) {
      return;
    }
    this.imageMenuVisible = false;
    this.imageMenuSvg = null;
    this.imageMenu.dataset.visible = "false";
    this.imageMenu.hidden = true;
    this.imageMenu.style.visibility = "hidden";
    this.imageMenu.setAttribute("aria-hidden", "true");
    document.removeEventListener("pointerdown", this.handleImageMenuPointerDown, true);
    document.removeEventListener("keydown", this.handleImageMenuKeydown);
    window.removeEventListener("blur", this.handleImageMenuBlur);
    window.removeEventListener("resize", this.handleImageMenuResize);
    window.removeEventListener("scroll", this.handleImageMenuScroll, true);
  }

  private handleImageDoubleClick(svg: string) {
    // 双击时直接打开，与右键菜单的"在新标签页中打开图像"行为一致
    if (this.tabManager) {
      void this.openImageInEditorTab(svg);
    } else {
      this.openImageInNewTab(svg);
    }
  }

  private async openImageInEditorTab(svg: string) {
    if (!this.tabManager) {
      this.openImageInNewTab(svg);
      return;
    }

    // 如果没有当前文件路径，回退到浏览器新标签页
    if (!this.currentFilePath) {
      this.openImageInNewTab(svg);
      return;
    }

    try {
      // 直接使用已经渲染好的 SVG 内容，创建虚拟文件条目
      const fileName = `${this.currentFilePath.split('/').pop()?.replace(/\.[^/.]+$/, "") || 'mermaid-diagram'}_preview.svg`;

      // 创建虚拟的 SVG 文件条目
      const entry: FsEntry = {
        name: fileName,
        path: `memory://${fileName}`, // 使用内存路径
        kind: "file",
      };

      // 创建 ViewerState
      const viewerState: ViewerState = {
        mode: "svg",
        content: svg,
      };

      // 通过 TabManager 创建新标签页
      this.tabManager.upsert(entry, viewerState);
      this.notify.show("已在编辑器中打开 Mermaid 图表预览");
    } catch (error) {
      console.error("在编辑器中打开SVG失败:", error);
      this.notify.show("在编辑器中打开失败，回退到浏览器打开");
      this.openImageInNewTab(svg);
    }
  }

  private openImageInNewTab(svg: string) {
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const blobUrl = URL.createObjectURL(blob);
    const opened = window.open(blobUrl, "_blank", "noopener,noreferrer");
    if (!opened) {
      this.notify.show("无法在新标签页中打开图像，可能被拦截。");
      URL.revokeObjectURL(blobUrl);
      return;
    }
    window.setTimeout(() => {
      URL.revokeObjectURL(blobUrl);
    }, 60_000);
  }

  private async fixMermaidWithAI(wrapper: HTMLElement, mermaidContent: string, errorMessage: string) {
    if (!this.currentWorkspaceRoot || !this.currentProjectName) {
      this.notify.show("缺少工作区信息，无法使用AI修复");
      return;
    }

    // 显示修复中状态
    wrapper.classList.remove("mermaid-error-state");
    wrapper.classList.add("mermaid-rendering");
    wrapper.innerHTML = "";

    const loadingContainer = document.createElement("div");
    loadingContainer.className = "mermaid-loading";
    loadingContainer.innerHTML = `
      <div class="mermaid-loading-spinner"></div>
      <p>AI正在修复Mermaid语法错误...</p>
    `;
    wrapper.appendChild(loadingContainer);

    try {
      const result = await invoke<AIFixResult>("fix_mermaid_with_ai", {
        workspacePath: this.currentWorkspaceRoot,
        projectName: this.currentProjectName,
        mermaidContent,
        errorMessage,
      });

      wrapper.classList.remove("mermaid-rendering");

      if (result.success && result.fixedContent) {
        // 修复成功，预览修复后的内容
        await this.previewFixedContent(wrapper, mermaidContent, result.fixedContent);
      } else {
        // 修复失败
        this.showError(wrapper,
          `AI修复失败: ${result.errorMessage || "未知错误"}`,
          () => void this.retryWrapper(wrapper),
          mermaidContent
        );
        this.notify.show(`AI修复失败: ${result.errorMessage || "未知错误"}`);
      }
    } catch (error) {
      wrapper.classList.remove("mermaid-rendering");
      console.error("AI修复过程中出错:", error);
      const errorMsg = typeof error === "string" ? error : (error as Error).message ?? "未知错误";
      this.showError(wrapper,
        `AI修复过程出错: ${errorMsg}`,
        () => void this.retryWrapper(wrapper),
        mermaidContent
      );
      this.notify.show(`AI修复过程出错: ${errorMsg}`);
    }
  }

  private async previewFixedContent(wrapper: HTMLElement, originalContent: string, fixedContent: string) {
    wrapper.innerHTML = "";

    const previewContainer = document.createElement("div");
    previewContainer.className = "mermaid-fix-preview";

    const title = document.createElement("h4");
    title.textContent = "AI修复结果预览";
    previewContainer.appendChild(title);

    // 原始代码
    const originalSection = document.createElement("div");
    originalSection.className = "mermaid-fix-section";
    const originalTitle = document.createElement("h5");
    originalTitle.textContent = "原始代码:";
    originalSection.appendChild(originalTitle);
    const originalPre = document.createElement("pre");
    originalPre.textContent = originalContent;
    originalSection.appendChild(originalPre);
    previewContainer.appendChild(originalSection);

    // 修复后代码
    const fixedSection = document.createElement("div");
    fixedSection.className = "mermaid-fix-section";
    const fixedTitle = document.createElement("h5");
    fixedTitle.textContent = "修复后代码:";
    fixedSection.appendChild(fixedTitle);
    const fixedPre = document.createElement("pre");
    fixedPre.textContent = fixedContent;
    fixedSection.appendChild(fixedPre);
    previewContainer.appendChild(fixedSection);

    // 操作按钮
    const actions = document.createElement("div");
    actions.className = "mermaid-fix-actions";

    const applyButton = document.createElement("button");
    applyButton.type = "button";
    applyButton.className = "mermaid-apply-fix-btn";
    applyButton.textContent = "应用修复";
    applyButton.addEventListener("click", () => {
      this.applyFixedContent(wrapper, fixedContent);
    });
    actions.appendChild(applyButton);

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "mermaid-cancel-fix-btn";
    cancelButton.textContent = "取消";
    cancelButton.addEventListener("click", () => {
      void this.retryWrapper(wrapper);
    });
    actions.appendChild(cancelButton);

    previewContainer.appendChild(actions);
    wrapper.appendChild(previewContainer);
  }

  private applyFixedContent(wrapper: HTMLElement, fixedContent: string) {
    // 更新wrapper的源数据
    wrapper.dataset.source = fixedContent;

    // 尝试渲染修复后的内容
    void this.renderWithApi(wrapper);

    this.notify.show("已应用AI修复的内容");
  }

  private async showMmdcPathConfig(wrapper: HTMLElement) {
    // 清空wrapper并显示配置界面
    wrapper.innerHTML = "";
    wrapper.classList.remove("mermaid-error-state");
    wrapper.classList.add("mermaid-config-state");

    const configContainer = document.createElement("div");
    configContainer.className = "mermaid-path-config";

    const title = document.createElement("h3");
    title.textContent = "配置 mmdc 路径";
    configContainer.appendChild(title);

    const description = document.createElement("p");
    description.textContent = "如果应用无法自动找到 mmdc 命令，您可以手动指定其完整路径。";
    configContainer.appendChild(description);

    // 获取当前配置的路径
    let currentPath = "";
    try {
      currentPath = (await invoke<string | null>("get_custom_mmdc_path")) || "";
    } catch (error) {
      console.error("获取自定义 mmdc 路径失败:", error);
    }

    const form = document.createElement("div");
    form.className = "mermaid-config-form";

    // 路径输入
    const inputGroup = document.createElement("div");
    inputGroup.className = "input-group";

    const label = document.createElement("label");
    label.textContent = "mmdc 可执行文件路径:";
    label.htmlFor = "mmdc-path-input";
    inputGroup.appendChild(label);

    const inputContainer = document.createElement("div");
    inputContainer.className = "input-container";

    const input = document.createElement("input");
    input.type = "text";
    input.id = "mmdc-path-input";
    input.placeholder = "/opt/homebrew/bin/mmdc";
    input.value = currentPath;
    inputContainer.appendChild(input);

    const browseButton = document.createElement("button");
    browseButton.type = "button";
    browseButton.className = "browse-btn";
    browseButton.textContent = "浏览";
    browseButton.addEventListener("click", async () => {
      try {
        const selected = await invoke<string | null>("pick_mmdc_file");
        if (selected) {
          input.value = selected;
        }
      } catch (error) {
        console.error("选择文件失败:", error);
        this.notify.show("选择文件失败");
      }
    });
    inputContainer.appendChild(browseButton);

    inputGroup.appendChild(inputContainer);
    form.appendChild(inputGroup);

    // 常见路径提示
    const hints = document.createElement("details");
    hints.className = "path-hints";
    hints.innerHTML = `
      <summary>常见安装路径参考</summary>
      <ul>
        <li>macOS Homebrew (ARM64): /opt/homebrew/bin/mmdc</li>
        <li>macOS Homebrew (Intel): /usr/local/bin/mmdc</li>
        <li>Linux: /usr/bin/mmdc 或 /usr/local/bin/mmdc</li>
        <li>npm 全局安装: npm root -g 查找路径，然后加上 /.bin/mmdc</li>
        <li>yarn 全局安装: yarn global bin 查找路径，然后加上 /mmdc</li>
      </ul>
    `;
    form.appendChild(hints);

    configContainer.appendChild(form);

    // 按钮组
    const actions = document.createElement("div");
    actions.className = "mermaid-config-actions";

    const saveButton = document.createElement("button");
    saveButton.type = "button";
    saveButton.className = "save-config-btn";
    saveButton.textContent = "保存";
    saveButton.addEventListener("click", async () => {
      const path = input.value.trim();
      if (!path) {
        this.notify.show("请输入路径");
        return;
      }

      try {
        await invoke("set_custom_mmdc_path", { path });
        this.notify.show("配置已保存，正在重新尝试渲染...");
        // 清除错误状态并重新渲染
        wrapper.classList.remove("mermaid-config-state");
        void this.renderWithApi(wrapper);
      } catch (error) {
        console.error("保存配置失败:", error);
        this.notify.show(`保存配置失败: ${error}`);
      }
    });
    actions.appendChild(saveButton);

    const clearButton = document.createElement("button");
    clearButton.type = "button";
    clearButton.className = "clear-config-btn";
    clearButton.textContent = "清除配置";
    clearButton.addEventListener("click", async () => {
      try {
        await invoke("clear_custom_mmdc_path");
        input.value = "";
        this.notify.show("已清除自定义配置，将使用自动检测");
      } catch (error) {
        console.error("清除配置失败:", error);
        this.notify.show("清除配置失败");
      }
    });
    actions.appendChild(clearButton);

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "cancel-config-btn";
    cancelButton.textContent = "取消";
    cancelButton.addEventListener("click", () => {
      wrapper.classList.remove("mermaid-config-state");
      wrapper.classList.add("mermaid-error-state");
      // 重新显示错误界面
      void this.showError(wrapper, this.getMmdcInstallHelp(), () => {
        void this.renderWithApi(wrapper);
      });
    });
    actions.appendChild(cancelButton);

    configContainer.appendChild(actions);
    wrapper.appendChild(configContainer);

    // 聚焦到输入框
    input.focus();
  }
}
