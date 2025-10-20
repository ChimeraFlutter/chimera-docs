export class StatusBar {
  constructor(
    private fileEl: HTMLElement,
    private infoEl: HTMLElement,
    private zoomEl: HTMLElement,
  ) {}

  setFile(value: string) {
    this.fileEl.textContent = value;
  }

  setInfo(value: string) {
    this.infoEl.textContent = value;
  }

  setZoom(value: string) {
    this.zoomEl.textContent = value;
  }

  reset() {
    this.setFile("未打开文件");
    this.setInfo("Ready");
    this.setZoom("100%");
  }
}
