import type { FsEntry, ViewerState } from "../../core/types";

export type TabId = string;

export interface TabData extends ViewerState {
  entry: FsEntry;
  dirty: boolean;
}

export interface TabRecord extends TabData {
  id: TabId;
}

export interface UpsertResult {
  record: TabRecord;
  isNew: boolean;
}

export interface TabLayoutInfo {
  id: TabId;
  width: number;
}

export interface OverflowResult {
  visible: TabId[];
  overflow: TabId[];
}
