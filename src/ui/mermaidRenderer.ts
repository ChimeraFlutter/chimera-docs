import type { Notification } from "./notification";

export class MermaidRenderer {
  private loadPromise: Promise<any> | null = null;
  private idSeed = 0;
  private loadFailed = false;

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
    return img;
  }
}
