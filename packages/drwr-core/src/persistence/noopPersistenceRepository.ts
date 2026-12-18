/**
 * Default {@link PersistenceRepository} — no durable library; only the active
 * document appears in {@link list}. {@link save} keeps ephemeral snapshots so
 * {@link load} / import flows on the same engine instance still work.
 */

import type { DiagramDocument, DocumentId } from "../types";
import { CannotDeleteActiveDocumentError, DocumentNotFoundError } from "./errors";
import type { DocumentMeta, PersistenceRepository } from "./IndexedDBRepository";

export type ActiveDocumentSource = () => DiagramDocument;

function metaFromDocument(doc: DiagramDocument): DocumentMeta {
  return {
    id: doc.id,
    name: doc.name,
    ...(doc.meta?.description !== undefined ? { description: doc.meta.description } : {}),
    ...(doc.meta?.tags !== undefined ? { tags: doc.meta.tags } : {}),
    ...(doc.meta?.sessionId !== undefined ? { sessionId: doc.meta.sessionId } : {}),
  };
}

const NOOP_REPO_BRAND = Symbol.for("@drwr/persistence-repository-noop");

export class NoopPersistenceRepository implements PersistenceRepository {
  readonly [NOOP_REPO_BRAND] = true;

  /** Id → snapshot for load/import; not exposed via list(). */
  private readonly snapshots = new Map<DocumentId, DiagramDocument>();

  constructor(private readonly activeDocument: ActiveDocumentSource) {}

  async save(doc: DiagramDocument): Promise<void> {
    this.snapshots.set(doc.id, structuredClone(doc));
  }

  async load(id: DocumentId): Promise<DiagramDocument> {
    const active = this.activeDocument();
    if (id === active.id) {
      return structuredClone(active);
    }
    const snapshot = this.snapshots.get(id);
    if (snapshot !== undefined) {
      return structuredClone(snapshot);
    }
    throw new DocumentNotFoundError(id);
  }

  async list(): Promise<readonly DocumentMeta[]> {
    return [metaFromDocument(this.activeDocument())];
  }

  async delete(id: DocumentId): Promise<void> {
    if (id === this.activeDocument().id) {
      throw new CannotDeleteActiveDocumentError(id);
    }
    this.snapshots.delete(id);
  }
}

export function isNoopPersistenceRepository(
  repository: PersistenceRepository,
): repository is NoopPersistenceRepository {
  return (repository as NoopPersistenceRepository)[NOOP_REPO_BRAND] === true;
}