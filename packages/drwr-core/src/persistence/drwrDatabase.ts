/**
 * Shared IndexedDB open / upgrade for the `drwr` database
 * (documents + app settings + templates + template palette groups + assets).
 */

export const DEFAULT_DB_NAME = "drwr";
export const DOCUMENTS_STORE_NAME = "documents";
export const APP_SETTINGS_STORE_NAME = "appSettings";
export const TEMPLATES_STORE_NAME = "templates";
export const TEMPLATE_PALETTE_GROUPS_STORE_NAME = "templatePaletteGroups";
export const ASSETS_STORE_NAME = "assets";
/**
 * v1: documents only; v2: + appSettings; v3: + templates catalog store;
 * v4: + templatePaletteGroups store; v5: + assets (Asset_Cache by contentHash).
 */
export const DB_VERSION = 5;

export interface OpenDrwrDatabaseOptions {
  readonly dbName?: string;
  readonly indexedDB?: IDBFactory;
}

/**
 * Ensure object stores exist during versionchange. Idempotent for all stores.
 */
export function upgradeDrwrDatabase(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(DOCUMENTS_STORE_NAME)) {
    db.createObjectStore(DOCUMENTS_STORE_NAME, { keyPath: "id" });
  }
  if (!db.objectStoreNames.contains(APP_SETTINGS_STORE_NAME)) {
    db.createObjectStore(APP_SETTINGS_STORE_NAME, { keyPath: "id" });
  }
  if (!db.objectStoreNames.contains(TEMPLATES_STORE_NAME)) {
    db.createObjectStore(TEMPLATES_STORE_NAME, { keyPath: "id" });
  }
  if (!db.objectStoreNames.contains(TEMPLATE_PALETTE_GROUPS_STORE_NAME)) {
    db.createObjectStore(TEMPLATE_PALETTE_GROUPS_STORE_NAME, { keyPath: "id" });
  }
  if (!db.objectStoreNames.contains(ASSETS_STORE_NAME)) {
    db.createObjectStore(ASSETS_STORE_NAME, { keyPath: "id" });
  }
}

/** Open the shared `drwr` database at {@link DB_VERSION}. */
export function openDrwrDatabase(options: OpenDrwrDatabaseOptions = {}): Promise<IDBDatabase> {
  const dbName = options.dbName ?? DEFAULT_DB_NAME;
  const idb = options.indexedDB ?? globalThis.indexedDB;
  if (idb === undefined) {
    return Promise.reject(
      new Error("IndexedDB open failed: indexedDB is not available in this environment"),
    );
  }

  return new Promise((resolve, reject) => {
    const request = idb.open(dbName, DB_VERSION);
    request.onupgradeneeded = () => {
      upgradeDrwrDatabase(request.result);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("IndexedDB open failed with an unknown error"));
  });
}
