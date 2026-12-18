/**
 * Document-wide z-index helpers shared by nodes and connectors.
 *
 * Nodes and connectors share one stacking space so bring-forward / send-back
 * and hit-testing can interleave shapes and lines.
 */

import type { DiagramDocument } from "../types";
import type { IDocumentStore } from "../store";

/** Next free z-index above every node and connector in the document. */
export function nextDocumentZIndex(document: DiagramDocument): number {
  const values = documentZIndexes(document);
  return values.length === 0 ? 0 : Math.max(...values) + 1;
}

export function maxDocumentZIndex(store: IDocumentStore): number {
  const values = documentZIndexes(store.getDocument());
  return values.length === 0 ? 0 : Math.max(...values);
}

export function minDocumentZIndex(store: IDocumentStore): number {
  const values = documentZIndexes(store.getDocument());
  return values.length === 0 ? 0 : Math.min(...values);
}

function documentZIndexes(document: DiagramDocument): readonly number[] {
  return [
    ...document.nodes.map((node) => node.zIndex),
    ...document.connectors.map((connector) => connector.zIndex),
  ];
}
