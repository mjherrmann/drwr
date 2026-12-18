/**
 * LocalTemplateCatalogStore — IndexedDB adapter for Template_Sync_Port (no network).
 */

import {
  DEFAULT_DB_NAME,
  openDrwrDatabase,
  TEMPLATE_PALETTE_GROUPS_STORE_NAME,
  TEMPLATES_STORE_NAME,
} from "../drwrDatabase";
import type { TemplateSyncPort } from "./TemplateSyncPort";
import type {
  CustomPaletteGroup,
  CustomPaletteGroupId,
  TemplateDefinition,
  TemplateId,
} from "./types";
import { TEMPLATE_DEFINITION_VERSION } from "./types";

export interface LocalTemplateCatalogStoreOptions {
  readonly dbName?: string;
  readonly indexedDB?: IDBFactory;
}

function isTemplateSnapshot(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const snapshot = value as Record<string, unknown>;
  return (
    Array.isArray(snapshot.nodes) &&
    Array.isArray(snapshot.connectors) &&
    Array.isArray(snapshot.groups) &&
    Array.isArray(snapshot.topLayerRefs)
  );
}

function normalizeCustomGroupId(
  value: unknown,
): CustomPaletteGroupId | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === "string") return value as CustomPaletteGroupId;
  return undefined;
}

function isTemplateDefinition(value: unknown): value is TemplateDefinition {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if (
    record.version !== TEMPLATE_DEFINITION_VERSION ||
    typeof record.id !== "string" ||
    typeof record.name !== "string" ||
    typeof record.createdAt !== "string" ||
    typeof record.updatedAt !== "string" ||
    !isTemplateSnapshot(record.snapshot)
  ) {
    return false;
  }
  const groupId = normalizeCustomGroupId(record.customGroupId);
  if (record.customGroupId !== undefined && groupId === undefined) {
    return false;
  }
  return true;
}

/** Normalize legacy records missing `customGroupId` to explicit null. */
export function normalizeTemplateDefinition(
  definition: TemplateDefinition,
): TemplateDefinition {
  return {
    ...definition,
    customGroupId: definition.customGroupId ?? null,
  };
}

function isCustomPaletteGroup(value: unknown): value is CustomPaletteGroup {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.name === "string" &&
    typeof record.createdAt === "string" &&
    typeof record.updatedAt === "string"
  );
}

/** v1 binding — IndexedDB only; MUST NOT perform network I/O. */
export class LocalTemplateCatalogStore implements TemplateSyncPort {
  private readonly dbName: string;
  private readonly idb: IDBFactory;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(options: LocalTemplateCatalogStoreOptions = {}) {
    this.dbName = options.dbName ?? DEFAULT_DB_NAME;
    this.idb = options.indexedDB ?? globalThis.indexedDB;
    if (this.idb === undefined) {
      throw new Error(
        "LocalTemplateCatalogStore construction failed: indexedDB is not available in this environment",
      );
    }
  }

  async list(): Promise<readonly TemplateDefinition[]> {
    const db = await this.openDb();
    const records = await this.runStoreTransaction<unknown[]>(
      db,
      TEMPLATES_STORE_NAME,
      "readonly",
      (store) => store.getAll(),
    );
    return records.filter(isTemplateDefinition).map(normalizeTemplateDefinition);
  }

  async get(id: TemplateId): Promise<TemplateDefinition | undefined> {
    const db = await this.openDb();
    const record = await this.runStoreTransaction<unknown>(
      db,
      TEMPLATES_STORE_NAME,
      "readonly",
      (store) => store.get(id),
    );
    return isTemplateDefinition(record)
      ? normalizeTemplateDefinition(record)
      : undefined;
  }

  async upsert(definition: TemplateDefinition): Promise<void> {
    const db = await this.openDb();
    const toStore = normalizeTemplateDefinition(definition);
    await this.runStoreTransaction(db, TEMPLATES_STORE_NAME, "readwrite", (store) =>
      store.put(toStore),
    );
  }

  async delete(id: TemplateId): Promise<void> {
    const db = await this.openDb();
    await this.runStoreTransaction(db, TEMPLATES_STORE_NAME, "readwrite", (store) =>
      store.delete(id),
    );
  }

  async listGroups(): Promise<readonly CustomPaletteGroup[]> {
    const db = await this.openDb();
    const records = await this.runStoreTransaction<unknown[]>(
      db,
      TEMPLATE_PALETTE_GROUPS_STORE_NAME,
      "readonly",
      (store) => store.getAll(),
    );
    return records.filter(isCustomPaletteGroup);
  }

  async getGroup(
    id: CustomPaletteGroupId,
  ): Promise<CustomPaletteGroup | undefined> {
    const db = await this.openDb();
    const record = await this.runStoreTransaction<unknown>(
      db,
      TEMPLATE_PALETTE_GROUPS_STORE_NAME,
      "readonly",
      (store) => store.get(id),
    );
    return isCustomPaletteGroup(record) ? record : undefined;
  }

  async upsertGroup(group: CustomPaletteGroup): Promise<void> {
    const db = await this.openDb();
    await this.runStoreTransaction(
      db,
      TEMPLATE_PALETTE_GROUPS_STORE_NAME,
      "readwrite",
      (store) => store.put(group),
    );
  }

  async deleteGroup(id: CustomPaletteGroupId): Promise<void> {
    const db = await this.openDb();
    await this.runStoreTransaction(
      db,
      TEMPLATE_PALETTE_GROUPS_STORE_NAME,
      "readwrite",
      (store) => store.delete(id),
    );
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

  private runStoreTransaction<T>(
    db: IDBDatabase,
    storeName: string,
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const request = operation(store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(request.error ?? new Error("IndexedDB request failed with an unknown error"));
    });
  }
}
