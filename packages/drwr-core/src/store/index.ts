/**
 * Document_Store module.
 *
 * The `DocumentStore` class is a **pure read projection** — it holds the
 * in-memory document snapshot and emits events. Mutations are owned by the
 * WASM Doc_Engine via the Op path; `replaceDocument()` is the canonical write
 * entry-point called after `doc_export_json`.
 *
 * Legacy write methods are retained for internal engine use (gesture previews,
 * commitBatch) and exposed on `IDocumentStore`. External consumers should
 * program against `IDocumentStoreReader`.
 */

export { DocumentStore } from "./DocumentStore";
export type { DocumentStoreConnectorIndex, DocumentStoreNodeIndex, DocumentStoreOptions, IDocumentStore, IDocumentStoreReader, NodeUpdate } from "./DocumentStore";
export {
  DEFAULT_GRID_UNIT_PX,
  DEFAULT_NODE_LABEL,
  DEFAULT_SHAPE_STYLE,
  DARK_DEFAULT_SHAPE_STYLE,
  createEmptyDocument,
  createNodeRecord,
  isDiagramDocumentEmpty,
} from "./factories";
export type { CreateEmptyDocumentOptions, CreateNodeRecordInput } from "./factories";
