import type { FsEntry, ViewerState } from "../../core/types";
import type { TabData, TabId, TabRecord, UpsertResult } from "./types";

function cloneRecord(id: TabId, data: TabData): TabRecord {
  return {
    id,
    entry: data.entry,
    content: data.content,
    mode: data.mode,
    svgState: data.svgState,
    dirty: data.dirty,
  };
}

export class TabState {
  private records = new Map<TabId, TabData>();
  private order: TabId[] = [];
  private activeId: TabId | null = null;

  upsert(entry: FsEntry, state: ViewerState): UpsertResult {
    const id = entry.path;
    const existing = this.records.get(id);
    const dirty = existing?.dirty ?? false;
    const next: TabData = {
      entry,
      content: state.content,
      mode: state.mode,
      svgState: state.svgState,
      dirty,
    };
    this.records.set(id, next);
    if (!existing) {
      this.order.push(id);
    }
    const record = cloneRecord(id, next);
    return { record, isNew: !existing };
  }

  updateState(id: TabId, state: ViewerState): TabRecord | null {
    const data = this.records.get(id);
    if (!data) {
      return null;
    }
    data.content = state.content;
    data.mode = state.mode;
    data.svgState = state.svgState;
    return cloneRecord(id, data);
  }

  remove(id: TabId): { record: TabRecord; nextActive: TabId | null } | null {
    const data = this.records.get(id);
    if (!data) {
      return null;
    }
    const index = this.order.indexOf(id);
    this.records.delete(id);
    if (index >= 0) {
      this.order.splice(index, 1);
    }
    if (this.activeId === id) {
      this.activeId = null;
    }
    const nextActive = this.order.length === 0 ? null : this.order[Math.min(index, this.order.length - 1)] ?? null;
    return {
      record: cloneRecord(id, data),
      nextActive,
    };
  }

  reset() {
    this.records.clear();
    this.order = [];
    this.activeId = null;
  }

  markDirty(id: TabId, dirty: boolean) {
    const data = this.records.get(id);
    if (!data) {
      return;
    }
    data.dirty = dirty;
  }

  isDirty(id: TabId) {
    return this.records.get(id)?.dirty ?? false;
  }

  hasDirtyTabs() {
    for (const data of this.records.values()) {
      if (data.dirty) {
        return true;
      }
    }
    return false;
  }

  getDirtyEntries(): FsEntry[] {
    const result: FsEntry[] = [];
    for (const data of this.records.values()) {
      if (data.dirty) {
        result.push(data.entry);
      }
    }
    return result;
  }

  setActive(id: TabId | null) {
    if (id && !this.records.has(id)) {
      return;
    }
    this.activeId = id;
  }

  getActiveId() {
    return this.activeId;
  }

  getRecord(id: TabId): TabRecord | null {
    const data = this.records.get(id);
    if (!data) {
      return null;
    }
    return cloneRecord(id, data);
  }

  getAll(): TabRecord[] {
    const result: TabRecord[] = [];
    for (const id of this.order) {
      const data = this.records.get(id);
      if (data) {
        result.push(cloneRecord(id, data));
      }
    }
    return result;
  }

  getOrder() {
    return [...this.order];
  }

  rename(oldId: TabId, entry: FsEntry): TabRecord | null {
    const data = this.records.get(oldId);
    if (!data) {
      return null;
    }
    const newId = entry.path;
    this.records.delete(oldId);
    data.entry = entry;
    this.records.set(newId, data);
    const index = this.order.indexOf(oldId);
    if (index >= 0) {
      this.order[index] = newId;
    }
    if (this.activeId === oldId) {
      this.activeId = newId;
    }
    return cloneRecord(newId, data);
  }
}
