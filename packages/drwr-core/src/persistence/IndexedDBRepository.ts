/**
 * IndexedDB_Repository — browser persistence for Diagram_Document records.
 */

import type { DiagramDocument, DocumentId } from "../types";
import { DocumentNotFoundError } from "./errors";
import type { DocumentSerializer, SerializedDiagramDocument } from "./DocumentSerializer";
import {
  DEFAULT_DB_NAME,
  DOCUMENTS_STORE_NAME,
  openDrwrDatabase,
} from "./drwrDatabase";

export interface DocumentMeta {
  readonly id: DocumentId;
  readonly name: string;
  readonly description?: string;
  readonly tags?: readonly string[];
  /** Sticky Session_Id when the diagram has been shared at least once. */
  readonly sessionId?: string;
}

/** Document storage contract for {@link RepositoryPersistencePort}. */
export interface PersistenceRepository {
  save(doc: DiagramDocument): Promise<void>;
  load(id: DocumentId): Promise<DiagramDocument>;
  list(): Promise<readonly DocumentMeta[]>;
  delete(id: DocumentId): Promise<void>;
}

/** @deprecated Use {@link PersistenceRepository}. */
export type IndexedDBRepository = PersistenceRepository;

export interface IndexedDBRepositoryOptions {
  readonly dbName?: string;
  readonly storeName?: string;
  readonly serializer: DocumentSerializer;
  readonly indexedDB?: IDBFactory;
}

export class BrowserIndexedDBRepository implements PersistenceRepository {
  private readonly dbName: string;
  private readonly storeName: string;
  private readonly serializer: DocumentSerializer;
  private readonly idb: IDBFactory;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(options: IndexedDBRepositoryOptions) {
    this.dbName = options.dbName ?? DEFAULT_DB_NAME;
    this.storeName = options.storeName ?? DOCUMENTS_STORE_NAME;
    this.serializer = options.serializer;
    this.idb = options.indexedDB ?? globalThis.indexedDB;
    if (this.idb === undefined) {
      throw new Error(
        "IndexedDBRepository construction failed: indexedDB is not available in this environment",
      );
    }
  }

  async save(doc: DiagramDocument): Promise<void> {
    const db = await this.openDb();
    const serialized = this.serializer.serialize(doc);
    await this.runTransaction(db, "readwrite", (store) => store.put(serialized));
  }

  async load(id: DocumentId): Promise<DiagramDocument> {
    const db = await this.openDb();
    const record = await this.runTransaction<SerializedDiagramDocument | undefined>(
      db,
      "readonly",
      (store) => store.get(id),
    );
    if (record === undefined) {
      throw new DocumentNotFoundError(id);
    }
    return this.serializer.deserialize(record);
  }

  async list(): Promise<readonly DocumentMeta[]> {
    const db = await this.openDb();
    const records = await this.runTransaction<SerializedDiagramDocument[]>(
      db,
      "readonly",
      (store) => store.getAll(),
    );
    return records.map((record) => {
      const description = normalizeListDescription(record.meta?.description);
      const tags = normalizeListTags(record.meta?.tags);
      const sessionId = normalizeListSessionId(record.meta?.sessionId);
      return {
        id: record.id as DocumentId,
        name: record.name,
        ...(description !== undefined ? { description } : {}),
        ...(tags !== undefined ? { tags } : {}),
        ...(sessionId !== undefined ? { sessionId } : {}),
      };
    });
  }

  async delete(id: DocumentId): Promise<void> {
    const db = await this.openDb();
    await this.runTransaction(db, "readwrite", (store) => store.delete(id));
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

function normalizeListDescription(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeListTags(raw: unknown): readonly string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const tags = raw
    .filter((tag): tag is string => typeof tag === "string")
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
  return tags.length > 0 ? tags : undefined;
}

/** Same well-formedness as DocumentSerializer Session_Id. */
function normalizeListSessionId(raw: unknown): string | undefined {
  if (typeof raw !== "string" || raw.length === 0) return undefined;
  if (!/^[A-Za-z0-9_-]{22}$/.test(raw)) return undefined;
  return raw;
}
