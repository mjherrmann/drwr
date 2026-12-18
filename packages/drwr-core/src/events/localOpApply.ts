/**
 * Local Op Apply — integration point that applies CrdtOps optimistically,
 * exports the updated document, and writes it back to the DocumentStore.
 *
 * Design flow (from design.md §Local Edit Flow):
 *   1. UI / Plugin emits user action
 *   2. Desugar layer creates field-level Ops
 *   3. Apply Ops locally via `doc_apply_ops_json` (WasmDocEngine)   ← here
 *   4. Call `doc_export_json` → `DocumentStore.replaceDocument()`   ← here
 *   5. DocumentStore emits bus events → React re-render
 *
 * Validates: Requirements 15.1
 */

import type { IDocumentStore } from "../store/DocumentStore";
import type { CrdtOp, OpApplyResult } from "./crdtOps";
import type { WasmDocEngine } from "./wasmDocEngine";

/**
 * Apply `ops` optimistically to the local WASM engine, export the resulting
 * document, and commit it to the store (which triggers bus events for React).
 *
 * On partial failure (some ops rejected), the valid ops are still applied and
 * the document is exported/stored. The returned `OpApplyResult` carries errors
 * for any rejected ops so callers can surface diagnostics.
 */
export function applyLocalOps(
  ops: readonly CrdtOp[],
  engine: WasmDocEngine,
  store: IDocumentStore,
): OpApplyResult {
  if (ops.length === 0) {
    return { success: true };
  }

  const result = engine.applyOps(ops);

  // Export and writeback regardless of partial failure — valid ops were applied.
  const doc = engine.exportDocument();
  store.replaceDocument(doc);

  return result;
}
