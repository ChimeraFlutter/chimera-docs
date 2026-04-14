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

export type MarkdownViewMode = "preview" | "edit" | "bilingual";

/**
 * 资源管理器状态
 * 用于保存和恢复展开的文件夹、选中项和滚动位置
 */
export interface ExplorerState {
  /** 工作区根目录路径 */
  workspaceRoot: string;

  /** 展开的文件夹路径列表 */
  expandedPaths: string[];

  /** 当前选中的文件/文件夹路径 */
  selectedPath: string | null;

  /** 垂直滚动位置 */
  scrollTop: number;

  /** 水平滚动位置 */
  scrollLeft: number;

  /** 最后保存时间（ISO 8601 格式） */
  lastSavedAt: string;
}
