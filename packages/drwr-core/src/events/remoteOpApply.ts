/**
 * Remote Op Apply — integration point that receives remote CrdtOps from
 * `ops.notify`, applies them through the WASM Doc_Engine (CRDT resolution),
 * exports the updated document, and writes it back to the DocumentStore.
 *
 * Design flow (from design.md §Remote Edit Flow):
 *   1. WebSocket receives `ops.notify` (remote Ops)
 *   2. Pass to `WasmDocEngine.applyOps(ops)` — CRDT resolve per Op
 *   3. Stale Ops silently discarded (local already has higher ts)
 *   4. `doc_export_json` → full doc JSON
 *   5. `DocumentStore.replaceDocument()` → bus events → React re-render
 *
 * Key difference from `applyLocalOps`:
 *   - Does NOT log to Op_Log (remote Ops are not local)
 *   - Clock advancement happens inside WASM (doc_apply_ops_json advances
 *     per Req 11.2)
 *   - No full-document replacement from a remote snapshot (Req 15.2, 15.3, 16.3)
 *
 * Validates: Requirements 15.2, 15.3, 16.3
 */

import type { IDocumentStore } from "../store/DocumentStore";
import type { CrdtOp, OpApplyResult } from "./crdtOps";
import { parseOpsNotify } from "./opsWireFormat";
import type { WasmDocEngine } from "./wasmDocEngine";

/**
 * Apply remote `ops` through the WASM CRDT engine, export the resulting
 * document, and commit it to the store. The WASM engine advances the local
 * Lamport clock internally when it encounters a higher remote timestamp.
 *
 * Stale ops (where local state already has a higher timestamp for the same
 * path) are silently discarded by the CRDT resolution inside WASM — no error
 * is surfaced for those.
 *
 * On partial failure (some ops rejected), valid ops are still applied and the
 * document is exported/stored. The returned `OpApplyResult` carries errors for
 * any rejected ops so callers can surface diagnostics.
 */
export function applyRemoteOps(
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

/**
 * Convenience wrapper: parse a raw `ops.notify` JSON-RPC notification string
 * and apply its ops through the CRDT engine.
 *
 * Throws if the JSON is not a valid `ops.notify` message (parse errors are not
 * swallowed — callers should handle at the WebSocket message boundary).
 */
export function handleOpsNotify(
  json: string,
  engine: WasmDocEngine,
  store: IDocumentStore,
): OpApplyResult {
  const ops = parseOpsNotify(json);
  return applyRemoteOps(ops, engine, store);
}
