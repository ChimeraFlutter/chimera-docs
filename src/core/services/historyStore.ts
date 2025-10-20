import { invoke } from "@tauri-apps/api/core";
import { extractName, normalizePathForComparison } from "../utils/path";

export interface HistoryRecord {
  path: string;
  name: string;
  lastOpenedAt: string;
}

export class HistoryStore {
  private entries: HistoryRecord[] = [];
  private initialized = false;
  private loadingPromise: Promise<void> | null = null;

  constructor(private notify: (message: string) => void) {}

  async load() {
    await this.ensureLoaded();
    return this.getEntries();
  }

  getEntries() {
    return [...this.entries];
  }

  async record(path: string, name: string) {
    await this.ensureLoaded();
    const key = normalizePathForComparison(path);
    const now = new Date().toISOString();
    const displayName = name && name.trim().length > 0 ? name : extractName(path);
    const index = this.entries.findIndex((entry) => normalizePathForComparison(entry.path) === key);
    if (index >= 0) {
      this.entries[index] = { path, name: displayName, lastOpenedAt: now };
    } else {
      this.entries.push({ path, name: displayName, lastOpenedAt: now });
    }
    this.sortEntries();
    await this.persist();
  }

  async remove(path: string) {
    await this.ensureLoaded();
    const key = normalizePathForComparison(path);
    const next = this.entries.filter((entry) => normalizePathForComparison(entry.path) !== key);
    if (next.length === this.entries.length) {
      return false;
    }
    this.entries = next;
    await this.persist();
    return true;
  }

  normalizeEntry(entry: HistoryRecord): HistoryRecord {
    const sanitized = this.sanitizeEntry(entry);
    if (sanitized) {
      return sanitized;
    }
    return {
      path: entry.path,
      name: typeof entry.name === "string" && entry.name.trim().length > 0 ? entry.name : extractName(entry.path),
      lastOpenedAt:
        typeof entry.lastOpenedAt === "string" && !Number.isNaN(Date.parse(entry.lastOpenedAt))
          ? entry.lastOpenedAt
          : new Date(0).toISOString(),
    };
  }

  private async ensureLoaded() {
    if (this.initialized) {
      if (this.loadingPromise) {
        await this.loadingPromise;
      }
      return;
    }
    if (!this.loadingPromise) {
      this.loadingPromise = this.fetchEntries();
    }
    await this.loadingPromise;
  }

  private async fetchEntries() {
    try {
      const result = await invoke<HistoryRecord[] | null>("load_history");
      if (Array.isArray(result)) {
        this.entries = result
          .map((entry) => this.sanitizeEntry(entry))
          .filter((entry): entry is HistoryRecord => entry !== null);
        this.sortEntries();
      } else {
        this.entries = [];
      }
    } catch (error) {
      console.error("加载历史记录失败", error);
      this.entries = [];
      this.notify("加载历史记录失败");
    } finally {
      this.initialized = true;
      this.loadingPromise = null;
    }
  }

  private sanitizeEntry(entry: HistoryRecord | null | undefined): HistoryRecord | null {
    if (!entry || typeof entry.path !== "string" || entry.path.trim().length === 0) {
      return null;
    }
    const name = typeof entry.name === "string" && entry.name.trim().length > 0 ? entry.name : extractName(entry.path);
    const timestamp =
      typeof entry.lastOpenedAt === "string" && !Number.isNaN(Date.parse(entry.lastOpenedAt))
        ? entry.lastOpenedAt
        : new Date(0).toISOString();
    return {
      path: entry.path,
      name,
      lastOpenedAt: timestamp,
    };
  }

  private getTimestamp(value: string) {
    const time = Date.parse(value);
    return Number.isNaN(time) ? 0 : time;
  }

  private sortEntries() {
    this.entries.sort((a, b) => this.getTimestamp(b.lastOpenedAt) - this.getTimestamp(a.lastOpenedAt));
  }

  private async persist() {
    try {
      await invoke("save_history", { entries: this.entries });
    } catch (error) {
      console.error("保存历史记录失败", error);
      this.notify("保存历史记录失败");
    }
  }
}
