import type { Notification } from "./notification";

export class MermaidRenderer {
  private loadPromise: Promise<any> | null = null;
  private idSeed = 0;
  private loadFailed = false;
  private imageMenu: HTMLDivElement | null = null;
  private imageMenuButton: HTMLButtonElement | null = null;
  private imageMenuVisible = false;
  private imageMenuSvg: string | null = null;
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

  constructor(private notify: Notification) {}

  async render(container: HTMLElement) {
    const blocks = Array.from(container.querySelectorAll<HTMLElement>("pre[data-mermaid]"));
    if (blocks.length === 0) {
      return;
    }

    const wrappers = blocks.map((block) => this.prepareWrapper(block));
    const renderable = wrappers.filter((wrapper) => (wrapper.dataset.source ?? "").trim().length > 0);
    if (renderable.length === 0) {
      return;
    }

    let mermaidApi: any;
    try {
      mermaidApi = await this.ensureMermaid();
    } catch (error) {
      console.error("Mermaid 库加载失败", error);
      this.showLoadErrorOnce();
      for (const wrapper of renderable) {
        this.showError(wrapper, "Mermaid 库加载失败", () => {
          void this.retryWrapper(wrapper);
        });
      }
      return;
    }

    for (const wrapper of renderable) {
      await this.renderWithApi(wrapper, mermaidApi);
    }
  }

  private async ensureMermaid(): Promise<any> {
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        const module = await import(/* @vite-ignore */ "https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs");
        const api = module.default ?? module;
        if (api && typeof api.initialize === "function") {
          api.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: "dark",
          });
        }
        return api;
      })();
    }
    try {
      return await this.loadPromise;
    } catch (error) {
      this.loadPromise = null;
      throw error;
    }
  }

  private showLoadErrorOnce() {
    if (this.loadFailed) {
      return;
    }
    this.loadFailed = true;
    this.notify.show("Mermaid 加载失败，请检查网络连接");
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

  private async renderWithApi(wrapper: HTMLElement, api: any) {
    const source = wrapper.dataset.source ?? "";
    if (!source) {
      return;
    }

    wrapper.innerHTML = "";
    wrapper.classList.add("mermaid-rendering");
    try {
      const id = `mermaid-${Date.now()}-${this.idSeed++}`;
      const { svg } = await api.render(id, source);
      wrapper.classList.remove("mermaid-rendering");
      const image = this.createImageNode(svg);
      wrapper.appendChild(image);
    } catch (error) {
      wrapper.classList.remove("mermaid-rendering");
      console.error("Mermaid 渲染失败", error);
      this.showError(wrapper, "Mermaid 渲染失败", () => {
        void this.retryWrapper(wrapper);
      });
      this.notify.show("Mermaid 渲染失败，请检查语法");
    }
  }

  private async retryWrapper(wrapper: HTMLElement) {
    wrapper.innerHTML = "";
    wrapper.classList.remove("mermaid-rendering");
    wrapper.classList.remove("mermaid-error-state");
    wrapper.classList.add("mermaid-rendering");
    let mermaidApi: any;
    try {
      mermaidApi = await this.ensureMermaid();
    } catch (error) {
      console.error("Mermaid 库加载失败", error);
      this.showLoadErrorOnce();
      this.showError(wrapper, "Mermaid 库加载失败", () => {
        void this.retryWrapper(wrapper);
      });
      return;
    }
    await this.renderWithApi(wrapper, mermaidApi);
  }

  private showError(wrapper: HTMLElement, message: string, retry?: () => void) {
    wrapper.classList.remove("mermaid-rendering");
    wrapper.classList.add("mermaid-error-state");
    wrapper.innerHTML = "";

    const container = document.createElement("div");
    container.className = "mermaid-error";

    const text = document.createElement("p");
    text.textContent = message;
    container.appendChild(text);

    if (retry) {
      const actions = document.createElement("div");
      actions.className = "mermaid-error-actions";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mermaid-retry-btn";
      button.textContent = "重试渲染";
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        void retry();
      });
      actions.appendChild(button);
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
        Open Image in New Tab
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
    button.addEventListener("click", () => {
      if (this.imageMenuSvg) {
        this.openImageInNewTab(this.imageMenuSvg);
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
}
