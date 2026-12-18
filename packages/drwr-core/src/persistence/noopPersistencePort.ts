/**
 * Default {@link PersistencePort} for the engine persistence {@link createDelegatingSlot}.
 * Used when no persistence plugin has registered an implementation.
 * Storage-backed calls are no-ops; the active document remains in memory only.
 */

import type { IDiagramEngine } from "../engine/types";
import { isDiagramDocumentEmpty } from "../store";
import type { DiagramDocument, DocumentId, DocumentMetaBlock, SharedFromMeta } from "../types";
import type { SerializedDiagramDocument } from "./DocumentSerializer";
import { CannotDeleteActiveDocumentError } from "./errors";
import type { DocumentMeta } from "./IndexedDBRepository";
import type { PersistencePort } from "./PersistencePort";
import { createNoopAssetPersistenceMethods } from "./persistenceAssetDefaults";

const NOOP_BRAND = Symbol.for("@drwr/persistence-noop");

export type NoopPersistencePort = PersistencePort & {
  readonly [NOOP_BRAND]: true;
};

function metaFromDocument(doc: DiagramDocument): DocumentMeta {
  return {
    id: doc.id,
    name: doc.name,
    ...(doc.meta?.description !== undefined ? { description: doc.meta.description } : {}),
    ...(doc.meta?.tags !== undefined ? { tags: doc.meta.tags } : {}),
    ...(doc.meta?.sessionId !== undefined ? { sessionId: doc.meta.sessionId } : {}),
  };
}

export function isNoopPersistencePort(
  port: PersistencePort | null | undefined,
): port is NoopPersistencePort {
  if (port === null || port === undefined) {
    return false;
  }
  return (port as NoopPersistencePort)[NOOP_BRAND] === true;
}

export function createNoopPersistencePort(engine: IDiagramEngine): NoopPersistencePort {
  const asset = createNoopAssetPersistenceMethods();
  const port: NoopPersistencePort = {
    [NOOP_BRAND]: true,
    ...asset,

    async save(): Promise<void> {
      /* no stored copy */
    },

    async load(id: DocumentId): Promise<void> {
      if (id === engine.documentStore.getDocument().id) {
        return;
      }
      /* unknown id — no library to load from */
    },

    async create(): Promise<void> {
      /* single in-memory document; no library */
    },

    async delete(id: DocumentId): Promise<void> {
      if (id === engine.documentStore.getDocument().id) {
        throw new CannotDeleteActiveDocumentError(id);
      }
    },

    async list(): Promise<readonly DocumentMeta[]> {
      return [metaFromDocument(engine.documentStore.getDocument())];
    },

    async import(
      _data: SerializedDiagramDocument | string,
      _options?: { readonly asNew?: true },
    ): Promise<void> {
      /* no-op */
    },

    async flush(): Promise<void> {
      /* no-op */
    },

    async upsertStoredDocument(_doc: DiagramDocument): Promise<void> {
      /* no-op */
    },

    async adoptSharedCopy(
      _remote: DiagramDocument,
      _options: { readonly sessionId: string; readonly sharedFrom: SharedFromMeta },
    ): Promise<void> {
      /* no-op */
    },

    async isDocumentEmpty(id: DocumentId): Promise<boolean> {
      if (id === engine.documentStore.getDocument().id) {
        return isDiagramDocumentEmpty(engine.documentStore.getDocument());
      }
      return true;
    },

    rename(name: string): void {
      engine.documentStore.updateDocumentName(name);
    },

    async updateMeta(
      id: DocumentId,
      patch: { readonly description?: string; readonly tags?: readonly string[] },
    ): Promise<void> {
      if (id !== engine.documentStore.getDocument().id) {
        return;
      }
      const current = engine.documentStore.getDocument().meta;
      const hasDescription = Object.prototype.hasOwnProperty.call(patch, "description");
      const hasTags = Object.prototype.hasOwnProperty.call(patch, "tags");
      const description = hasDescription
        ? patch.description !== undefined && patch.description.trim().length > 0
          ? patch.description.trim()
          : undefined
        : current?.description;
      const tags = hasTags ? patch.tags : current?.tags;
      const sharedFrom = current?.sharedFrom;
      const sessionId = current?.sessionId;
      const next: DocumentMetaBlock = {
        ...(sharedFrom !== undefined ? { sharedFrom } : {}),
        ...(sessionId !== undefined ? { sessionId } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(tags !== undefined ? { tags } : {}),
      };
      engine.documentStore.updateDocumentMeta(
        Object.keys(next).length === 0 ? undefined : next,
      );
    },
  };

  return port;
}