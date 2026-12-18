import {
  DocumentNotFoundError,
  type DiagramDocument,
  type DocumentId,
  type DocumentMeta,
  type PersistenceRepository,
} from "@drwr/core";

function metaFromDocument(doc: DiagramDocument): DocumentMeta {
  return {
    id: doc.id,
    name: doc.name,
    ...(doc.meta?.description !== undefined ? { description: doc.meta.description } : {}),
    ...(doc.meta?.tags !== undefined ? { tags: doc.meta.tags } : {}),
    ...(doc.meta?.sessionId !== undefined ? { sessionId: doc.meta.sessionId } : {}),
  };
}

/** In-memory {@link PersistenceRepository} (per engine instance). */
export class InMemoryPersistenceRepository implements PersistenceRepository {
  private readonly documents = new Map<DocumentId, DiagramDocument>();

  /** Seed the store with the engine's initial document (sync, on plugin install). */
  seed(initial: DiagramDocument): void {
    this.documents.set(initial.id, structuredClone(initial));
  }

  async save(doc: DiagramDocument): Promise<void> {
    this.documents.set(doc.id, structuredClone(doc));
  }

  async load(id: DocumentId): Promise<DiagramDocument> {
    const doc = this.documents.get(id);
    if (doc === undefined) {
      throw new DocumentNotFoundError(id);
    }
    return structuredClone(doc);
  }

  async list(): Promise<readonly DocumentMeta[]> {
    return [...this.documents.values()].map(metaFromDocument);
  }

  async delete(id: DocumentId): Promise<void> {
    if (!this.documents.delete(id)) {
      throw new DocumentNotFoundError(id);
    }
  }
}