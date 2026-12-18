/**
 * Asset_Cache — IndexedDB blob cache keyed by contentHash (SHA-256 hex).
 */

import {
  ASSETS_STORE_NAME,
  DEFAULT_DB_NAME,
  openDrwrDatabase,
} from "./drwrDatabase";

export type AssetCacheRecord = {
  /** SHA-256 hex — keyPath */
  readonly id: string;
  readonly blob: Blob;
  readonly mime: string;
  readonly byteLength: number;
  /** Optional last-seen remote asset id for debugging */
  readonly assetId?: string;
  readonly updatedAt: number;
};

export type AssetCacheRepositoryOptions = {
  readonly dbName?: string;
  readonly storeName?: string;
  readonly indexedDB?: IDBFactory;
};

export interface AssetCacheRepository {
  putAsset(record: AssetCacheRecord): Promise<void>;
  getAsset(contentHash: string): Promise<AssetCacheRecord | null>;
  deleteAsset(contentHash: string): Promise<void>;
  deleteAssets(contentHashes: readonly string[]): Promise<void>;
}

export class BrowserAssetCacheRepository implements AssetCacheRepository {
  private readonly dbName: string;
  private readonly storeName: string;
  private readonly idb: IDBFactory;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(options: AssetCacheRepositoryOptions = {}) {
    this.dbName = options.dbName ?? DEFAULT_DB_NAME;
    this.storeName = options.storeName ?? ASSETS_STORE_NAME;
    this.idb = options.indexedDB ?? globalThis.indexedDB;
    if (this.idb === undefined) {
      throw new Error(
        "AssetCacheRepository construction failed: indexedDB is not available in this environment",
      );
    }
  }

  async putAsset(record: AssetCacheRecord): Promise<void> {
    const db = await this.openDb();
    await this.runTransaction(db, "readwrite", (store) => store.put(record));
  }

  async getAsset(contentHash: string): Promise<AssetCacheRecord | null> {
    const db = await this.openDb();
    const record = await this.runTransaction<AssetCacheRecord | undefined>(
      db,
      "readonly",
      (store) => store.get(contentHash),
    );
    return record ?? null;
  }

  async deleteAsset(contentHash: string): Promise<void> {
    const db = await this.openDb();
    await this.runTransaction(db, "readwrite", (store) => store.delete(contentHash));
  }

  async deleteAssets(contentHashes: readonly string[]): Promise<void> {
    if (contentHashes.length === 0) return;
    const db = await this.openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(this.storeName, "readwrite");
      const store = tx.objectStore(this.storeName);
      for (const hash of contentHashes) {
        store.delete(hash);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("AssetCacheRepository deleteAssets failed"));
    });
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise === null) {
      this.dbPromise = openDrwrDatabase({
        dbName: this.dbName,
        indexedDB: this.idb,
      });
    }
    return this.dbPromise;
  }

  private runTransaction<T>(
    db: IDBDatabase,
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, mode);
      const store = tx.objectStore(this.storeName);
      const request = operation(store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(request.error ?? new Error("IndexedDB request failed with an unknown error"));
    });
  }
}
