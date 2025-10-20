import type { SvgBoundingBox, SvgViewBox, SvgViewportState } from "../core/types";
import { clamp } from "../core/utils/number";

export class SvgViewport {
  private svgElement: SVGSVGElement | null = null;
  private svgContentGroup: SVGGElement | null = null;
  private baseViewBox: SvgViewBox | null = null;
  private currentViewBox: SvgViewBox | null = null;
  private intrinsicViewBox: SvgViewBox | null = null;
  private minWidth = 0.001;
  private maxWidth = Number.POSITIVE_INFINITY;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private stateChangeHandler: (state: SvgViewportState) => void = () => {};

  constructor(
    private container: HTMLElement,
    private canvas: HTMLElement,
    private onZoomChange: (scale: number) => void,
  ) {
    this.bindEvents();
  }

  reset() {
    if (this.baseViewBox) {
      this.applyViewBox(this.baseViewBox, true);
    }
  }

  loadSvg(svgText: string, initialState?: SvgViewportState) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, "image/svg+xml");
    const parserError = doc.querySelector("parsererror");
    if (parserError) {
      throw new Error("无法解析 SVG 文件。");
    }

    const svgElement = doc.documentElement;
    svgElement.querySelectorAll("script").forEach((script) => script.remove());

    this.canvas.replaceChildren(svgElement);
    this.svgElement = svgElement instanceof SVGSVGElement ? svgElement : null;
    this.svgContentGroup = null;
    this.intrinsicViewBox = null;

    if (this.svgElement) {
      this.intrinsicViewBox = this.extractViewBox(this.svgElement);
      this.svgElement.removeAttribute("width");
      this.svgElement.removeAttribute("height");
      this.svgElement.style.removeProperty("width");
      this.svgElement.style.removeProperty("height");
      this.svgElement.style.maxWidth = "none";
      this.svgElement.style.maxHeight = "none";
      this.svgElement.style.background = "transparent";
      this.svgElement.style.backgroundColor = "transparent";
      this.svgElement.style.width = "100%";
      this.svgElement.style.height = "100%";

      const namespace = "http://www.w3.org/2000/svg";
      const wrapper = document.createElementNS(namespace, "g");
      wrapper.setAttribute("data-svg-viewport", "true");

      const children = Array.from(this.svgElement.childNodes);
      this.svgElement.replaceChildren();
      for (const node of children) {
        if (node instanceof SVGDefsElement) {
          this.svgElement.appendChild(node);
        } else {
          wrapper.appendChild(node);
        }
      }

      this.svgElement.appendChild(wrapper);
      this.svgContentGroup = wrapper;
      if (!this.svgElement.hasAttribute("preserveAspectRatio")) {
        this.svgElement.setAttribute("preserveAspectRatio", "xMidYMid meet");
      }
    }

    const contentBox = this.getContentBoundingBox();
    const combinedBox = this.combineViewBoxes(this.intrinsicViewBox, contentBox);
    const baseSource = combinedBox ?? this.intrinsicViewBox ?? contentBox ?? { x: 0, y: 0, width: 100, height: 100 };
    const normalizedBase = this.ensurePositiveDimensions(baseSource);
    if (import.meta.env?.DEV) {
      console.debug("[SvgViewport] base bounds", {
        intrinsic: this.intrinsicViewBox,
        content: contentBox,
        combined: combinedBox,
        normalized: normalizedBase,
      });
    }
    this.baseViewBox = normalizedBase;
    this.minWidth = normalizedBase.width / 100;
    this.maxWidth = normalizedBase.width * 100;

    const defaultViewBox = initialState
      ? this.normalizeViewBox(initialState.viewBox)
      : this.createInitialViewBox(normalizedBase);

    this.applyViewBox(defaultViewBox, true);
  }

  getSvgElement(): SVGSVGElement | null {
    return this.svgElement;
  }

  getState(): SvgViewportState {
    if (this.currentViewBox) {
      return { viewBox: { ...this.currentViewBox } };
    }
    if (this.baseViewBox) {
      return { viewBox: { ...this.baseViewBox } };
    }
    return { viewBox: { x: 0, y: 0, width: 100, height: 100 } };
  }

  getBaseViewBox(): SvgViewBox | null {
    return this.baseViewBox ? { ...this.baseViewBox } : null;
  }

  setStateChangeHandler(handler: (state: SvgViewportState) => void) {
    this.stateChangeHandler = handler;
  }

  applyState(state: SvgViewportState, silent = false) {
    this.applyViewBox(state.viewBox, !silent);
  }

  resetDragState() {
    this.dragging = false;
  }

  private bindEvents() {
    this.container.addEventListener("wheel", (event) => this.onWheel(event), {
      passive: false,
    });
    this.container.addEventListener("contextmenu", (event) => event.preventDefault());
    this.container.addEventListener("mousedown", (event) => this.onMouseDown(event));
    window.addEventListener("mousemove", (event) => this.onMouseMove(event));
    window.addEventListener("mouseup", () => this.stopDrag());
  }

  private onWheel(event: WheelEvent) {
    if (!this.currentViewBox) {
      return;
    }

    event.preventDefault();
    const factor = event.deltaY < 0 ? 1 / 1.12 : 1.12;
    const { tx, ty } = this.getEventRatios(event.clientX, event.clientY);
    this.zoomAt(tx, ty, factor);
  }

  private onMouseDown(event: MouseEvent) {
    if (event.button !== 2) {
      return;
    }

    event.preventDefault();
    this.dragging = true;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
  }

  private onMouseMove(event: MouseEvent) {
    if (!this.dragging || !this.currentViewBox) {
      return;
    }

    event.preventDefault();
    const deltaX = event.clientX - this.lastX;
    const deltaY = event.clientY - this.lastY;
    this.panBy(deltaX, deltaY);
    this.lastX = event.clientX;
    this.lastY = event.clientY;
  }

  private stopDrag() {
    this.dragging = false;
  }

  private zoomAt(ratioX: number, ratioY: number, factor: number) {
    if (!this.currentViewBox) {
      return;
    }

    const newWidth = clamp(this.currentViewBox.width * factor, this.minWidth, this.maxWidth);
    const scaleRatio = newWidth / this.currentViewBox.width;
    const newHeight = this.currentViewBox.height * scaleRatio;

    const clampedX = clamp(ratioX, 0, 1);
    const clampedY = clamp(ratioY, 0, 1);
    const focusX = this.currentViewBox.x + clampedX * this.currentViewBox.width;
    const focusY = this.currentViewBox.y + clampedY * this.currentViewBox.height;

    const newX = focusX - clampedX * newWidth;
    const newY = focusY - clampedY * newHeight;

    this.applyViewBox({ x: newX, y: newY, width: newWidth, height: newHeight });
  }

  private panBy(deltaXpx: number, deltaYpx: number) {
    if (!this.currentViewBox) {
      return;
    }

    const rect = this.container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    const deltaX = (-deltaXpx / rect.width) * this.currentViewBox.width;
    const deltaY = (-deltaYpx / rect.height) * this.currentViewBox.height;

    this.applyViewBox({
      x: this.currentViewBox.x + deltaX,
      y: this.currentViewBox.y + deltaY,
      width: this.currentViewBox.width,
      height: this.currentViewBox.height,
    });
  }

  private applyViewBox(viewBox: SvgViewBox, notify = true) {
    if (!this.svgElement) {
      return;
    }

    const normalized = this.normalizeViewBox(viewBox);
    this.currentViewBox = normalized;
    this.svgElement.setAttribute(
      "viewBox",
      `${normalized.x} ${normalized.y} ${normalized.width} ${normalized.height}`,
    );

    if (notify) {
      this.emitStateChange();
    }
  }

  private createInitialViewBox(base: SvgViewBox): SvgViewBox {
    return { ...base };
  }

  private normalizeViewBox(viewBox: SvgViewBox): SvgViewBox {
    const baseWidth = this.baseViewBox?.width ?? 1;
    const baseHeight = this.baseViewBox?.height ?? 1;
    const rawWidth = Number.isFinite(viewBox.width) && viewBox.width > 0 ? viewBox.width : this.minWidth;
    const ratioSource = Number.isFinite(viewBox.height) && viewBox.height > 0 ? viewBox.height / rawWidth : baseHeight / baseWidth;
    const clampedWidth = clamp(rawWidth, this.minWidth, this.maxWidth);
    const height = Math.max(clampedWidth * (ratioSource || 1), this.minWidth * 0.5);
    return {
      x: Number.isFinite(viewBox.x) ? viewBox.x : 0,
      y: Number.isFinite(viewBox.y) ? viewBox.y : 0,
      width: clampedWidth,
      height,
    };
  }

  private ensurePositiveDimensions(box: SvgViewBox): SvgViewBox {
    const width = box.width <= 0 ? 100 : box.width;
    const height = box.height <= 0 ? width : box.height;
    return { x: box.x, y: box.y, width, height };
  }

  private extractViewBox(element: SVGSVGElement): SvgViewBox | null {
    const viewBox = element.viewBox?.baseVal;
    if (
      viewBox &&
      Number.isFinite(viewBox.width) &&
      Number.isFinite(viewBox.height) &&
      (viewBox.width > 0 || viewBox.height > 0)
    ) {
      return { x: viewBox.x, y: viewBox.y, width: viewBox.width, height: viewBox.height };
    }
    return null;
  }

  private combineViewBoxes(primary: SvgViewBox | null, secondary: SvgViewBox | null): SvgViewBox | null {
    if (!primary && !secondary) {
      return null;
    }
    if (!primary) {
      return secondary ? { ...secondary } : null;
    }
    if (!secondary) {
      return { ...primary };
    }

    const minX = Math.min(primary.x, secondary.x);
    const minY = Math.min(primary.y, secondary.y);
    const maxX = Math.max(primary.x + primary.width, secondary.x + secondary.width);
    const maxY = Math.max(primary.y + primary.height, secondary.y + secondary.height);

    const width = maxX - minX;
    const height = maxY - minY;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return { x: minX, y: minY, width: Math.max(width, 1), height: Math.max(height, 1) };
    }

    return { x: minX, y: minY, width, height };
  }

  private getEventRatios(clientX: number, clientY: number) {
    const rect = this.container.getBoundingClientRect();
    const tx = rect.width > 0 ? (clientX - rect.left) / rect.width : 0.5;
    const ty = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
    return { tx, ty };
  }

  private emitStateChange() {
    if (!this.currentViewBox || !this.baseViewBox) {
      this.onZoomChange(1);
      return;
    }
    const zoom = this.baseViewBox.width / this.currentViewBox.width;
    this.onZoomChange(zoom);
    this.stateChangeHandler({ viewBox: { ...this.currentViewBox } });
  }

  private getContentBoundingBox(): SvgBoundingBox | null {
    const target = this.svgContentGroup ?? this.svgElement;
    if (!target) {
      return null;
    }

    try {
      const box = target.getBBox();
      if (
        Number.isFinite(box.width) &&
        Number.isFinite(box.height) &&
        (box.width > 0 || box.height > 0)
      ) {
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      }
    } catch {
      // ignore and fallback
    }

    const svgTarget = target instanceof SVGSVGElement ? target : null;
    const viewBox = svgTarget?.viewBox?.baseVal;
    if (
      viewBox &&
      Number.isFinite(viewBox.width) &&
      Number.isFinite(viewBox.height) &&
      (viewBox.width > 0 || viewBox.height > 0)
    ) {
      return { x: viewBox.x, y: viewBox.y, width: viewBox.width, height: viewBox.height };
    }

    const width = this.parseDimension(target.getAttribute("width"));
    const height = this.parseDimension(target.getAttribute("height"));
    if (width !== null && height !== null) {
      return { x: 0, y: 0, width, height };
    }

    return null;
  }

  private parseDimension(value: string | null): number | null {
    if (!value) {
      return null;
    }

    const parsed = Number.parseFloat(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return null;
    }

    return parsed;
  }
}
