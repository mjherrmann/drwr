/**
 * Persistence_Port — documents plus image assets (cache + optional remote sync).
 * Implemented by persistence plugins; consumed by the engine and editor shell.
 */

import type { DiagramDocument, DocumentId, SharedFromMeta } from "../types";
import type {
  PersistenceAssetDownloadContext,
  PersistenceAssetUploadContext,
  PersistenceImageAssetUploadInput,
  PersistenceImageAssetUploadResult,
  RemoteImageAssetBindable,
} from "./assetPersistenceTypes";
import type { SerializedDiagramDocument } from "./DocumentSerializer";
import type { DocumentMeta } from "./IndexedDBRepository";

export interface PersistencePort extends RemoteImageAssetBindable {
  /** Persist the current in-memory document to storage. */
  save(): Promise<void>;
  /** Load a document by id, replace in-memory state, and clear history. */
  load(id: DocumentId): Promise<void>;
  /** Create a new empty document, persist it, and make it active. */
  create(options?: { readonly name?: string }): Promise<void>;
  /** Delete a stored document. Throws if id is the currently active document. */
  delete(id: DocumentId): Promise<void>;
  /** List stored document metadata. */
  list(): Promise<readonly DocumentMeta[]>;
  /** Import a serialized document, mint a new id, persist, and load it. */
  import(
    data: SerializedDiagramDocument | string,
    options?: { readonly asNew?: true },
  ): Promise<void>;
  /** Flush any pending autosave immediately. */
  flush(): Promise<void>;
  /**
   * Adopt a remote shared copy: reuse existing local entry with same sessionId
   * or mint a new local id. Activate and emit document:loaded.
   */
  adoptSharedCopy(
    remote: DiagramDocument,
    options: {
      readonly sessionId: string;
      readonly sharedFrom: SharedFromMeta;
    },
  ): Promise<void>;
  /**
   * Upsert a document into the library without activating it (remote hydrate).
   * Does not change the in-memory active document.
   */
  upsertStoredDocument(doc: DiagramDocument): Promise<void>;
  /** True when the document has no nodes and no connectors. */
  isDocumentEmpty(id: DocumentId): Promise<boolean>;
  /** Rename the active document and schedule autosave. */
  rename(name: string): void;
  /** Update description/tags for a document by id. */
  updateMeta(
    id: DocumentId,
    patch: { readonly description?: string; readonly tags?: readonly string[] },
  ): Promise<void>;

  /** True when a remote Diagram_CRUD client is bound for asset + library sync. */
  isRemoteSyncLive(): boolean;

  uploadImageAsset(
    input: PersistenceImageAssetUploadInput,
    context: PersistenceAssetUploadContext,
  ): Promise<PersistenceImageAssetUploadResult>;

  resolveImageAssetToObjectUrl(
    args: {
      readonly assetId: string;
      readonly contentHash: string;
      readonly mime?: string;
    },
    context: PersistenceAssetDownloadContext,
  ): Promise<string>;

  deleteRemoteImageAsset(
    context: Extract<PersistenceAssetUploadContext, { mode: "owner" }>,
    assetId: string,
    options?: { readonly retryOnce?: boolean },
  ): Promise<void>;

  deleteCachedAsset(contentHash: string): Promise<void>;

  getCachedAssetBlob(contentHash: string): Promise<Blob | null>;
}
