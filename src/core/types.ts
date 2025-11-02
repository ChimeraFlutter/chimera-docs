export type EntryKind = "file" | "directory";

export interface FsEntry {
  name: string;
  path: string;
  kind: EntryKind;
}

export type ViewerMode = "markdown" | "mermaid" | "svg" | "text" | "unsupported";

export interface SvgViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SvgViewportState {
  viewBox: SvgViewBox;
}

export interface SvgBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewerState {
  mode: ViewerMode;
  content: string;
  svgState?: SvgViewportState;
}

export interface MermaidPreviewResponse {
  svg: string;
  cachePath: string;
  fromCache: boolean;
}

export type ExplorerSelectHandler = (entry: FsEntry) => void;

export type MarkdownViewMode = "preview" | "edit";
