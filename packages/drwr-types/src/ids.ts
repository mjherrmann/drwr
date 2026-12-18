/**
 * Branded identifier types.
 *
 * Ids are nominal `string` brands so that a `NodeId` cannot be passed where a
 * `ConnectorId` or `DocumentId` is expected, even though all are strings at
 * runtime. Id generation lives in `DocumentStore`; these are type-level brands
 * plus thin casting helpers used by the store and persistence layers.
 */

export type NodeId = string & { readonly __brand: "NodeId" };
export type ConnectorId = string & { readonly __brand: "ConnectorId" };
export type DocumentId = string & { readonly __brand: "DocumentId" };
export type GroupId = string & { readonly __brand: "GroupId" };

/** Cast a raw string into a `NodeId`. Callers are responsible for uniqueness. */
export function asNodeId(value: string): NodeId {
  return value as NodeId;
}

/** Cast a raw string into a `ConnectorId`. Callers are responsible for uniqueness. */
export function asConnectorId(value: string): ConnectorId {
  return value as ConnectorId;
}

/** Cast a raw string into a `DocumentId`. */
export function asDocumentId(value: string): DocumentId {
  return value as DocumentId;
}

/** Cast a raw string into a `GroupId`. Callers are responsible for uniqueness. */
export function asGroupId(value: string): GroupId {
  return value as GroupId;
}
