export class Notification {
  private timer: number | null = null;
  private element: HTMLElement | null = null;

  show(message: string, duration = 3200) {
    if (this.element) {
      this.element.remove();
    }

    const node = document.createElement("div");
    node.className = "notification";
    node.textContent = message;
    document.body.appendChild(node);
    this.element = node;

    if (this.timer !== null) {
      window.clearTimeout(this.timer);
    }

    this.timer = window.setTimeout(() => {
      node.remove();
      this.element = null;
      this.timer = null;
    }, duration);
  }
}
