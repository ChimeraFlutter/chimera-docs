interface CachedTranslation {
  hash: string;
  original: string;
  translated: string;
  timestamp: number;
  sourceLanguage: string;
}

export class TranslationCache {
  private db: IDBDatabase | null = null;
  private readonly DB_NAME = "xdoc-translations";
  private readonly STORE_NAME = "translations";

  async init(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.DB_NAME, 1);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(this.STORE_NAME)) {
          db.createObjectStore(this.STORE_NAME, { keyPath: "hash" });
        }
      };
    });
  }

  async get(content: string): Promise<string | null> {
    if (!this.db) return null;

    const hash = await this.hashContent(content);
    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([this.STORE_NAME], "readonly");
      const store = transaction.objectStore(this.STORE_NAME);
      const request = store.get(hash);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const result = request.result as CachedTranslation | undefined;
        resolve(result?.translated || null);
      };
    });
  }

  async set(content: string, translated: string, sourceLanguage: string): Promise<void> {
    if (!this.db) return;

    const hash = await this.hashContent(content);
    const entry: CachedTranslation = {
      hash,
      original: content,
      translated,
      timestamp: Date.now(),
      sourceLanguage
    };

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([this.STORE_NAME], "readwrite");
      const store = transaction.objectStore(this.STORE_NAME);
      const request = store.put(entry);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve();
    });
  }

  private async hashContent(content: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(content);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
  }
}
