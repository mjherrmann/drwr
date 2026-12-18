/**
 * Persistence errors.
 */

import type { DocumentId } from "../types";

export class UnknownTypeError extends Error {
  readonly typeId: string;

  constructor(typeId: string) {
    super(`deserialize failed: unknown type '${typeId}' is not registered`);
    this.name = "UnknownTypeError";
    this.typeId = typeId;
  }
}

export class DocumentNotFoundError extends Error {
  readonly documentId: DocumentId;

  constructor(documentId: DocumentId) {
    super(`load failed: no document with id '${documentId}' exists in storage`);
    this.name = "DocumentNotFoundError";
    this.documentId = documentId;
  }
}

export class CannotDeleteActiveDocumentError extends Error {
  readonly documentId: DocumentId;

  constructor(documentId: DocumentId) {
    super(`deleteDocument failed: cannot delete the currently loaded document '${documentId}'`);
    this.name = "CannotDeleteActiveDocumentError";
    this.documentId = documentId;
  }
}
