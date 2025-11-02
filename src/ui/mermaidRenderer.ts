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
    // 检查 mmdc 是否可用
    try {
      await invoke<boolean>("check_mmdc_available");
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
    this.notify.show("Mermaid 渲染工具不可用，请先安装 @mermaid-js/mermaid-cli");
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
      const errorMessage = (error as Error).message ?? "未知错误";
      this.showError(wrapper, `Mermaid 渲染失败: ${errorMessage}`, () => {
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
        this.showError(wrapper, "未检测到 mmdc 命令。请先安装 @mermaid-js/mermaid-cli（npm install -g @mermaid-js/mermaid-cli）。", () => {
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

    if (retry || this.isAIEnabled()) {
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
      const errorMsg = (error as Error).message ?? "未知错误";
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
}
