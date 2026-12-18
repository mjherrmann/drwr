/**
 * CmRDT Op types for the document sync layer.
 *
 * Discriminated union of `set`, `insert`, and `delete` operations that form
 * the wire protocol between peers and the WASM Doc_Engine.
 */

/** Assigns a scalar or object value to a document path (LWW register). */
export interface SetOp {
  readonly op: "set";
  readonly path: string;
  readonly value: unknown;
  readonly ts: number;
  readonly peer: string;
}

/** Adds an entry to an OR-Set collection (nodes or connectors). */
export interface InsertOp {
  readonly op: "insert";
  readonly path: string;
  readonly id: string;
  readonly value: Record<string, unknown>;
  readonly ts: number;
  readonly peer: string;
}

/** Tombstones an entry in an OR-Set collection. */
export interface DeleteOp {
  readonly op: "delete";
  readonly path: string;
  readonly id: string;
  readonly ts: number;
  readonly peer: string;
}

/** Discriminated union of all CmRDT operations. */
export type CrdtOp = SetOp | InsertOp | DeleteOp;

/** Per-op error detail returned by the WASM engine on partial failure. */
export interface OpError {
  readonly index: number;
  readonly message: string;
}

/** Result of applying an Op batch via the WASM Doc_Engine. */
export interface OpApplyResult {
  readonly success: boolean;
  readonly errors?: readonly OpError[];
}

/** A serialized batch of Ops sized for wire transmission (≤ 28 KB). */
export interface WireChunk {
  readonly ops: readonly CrdtOp[];
  /** Unique chunk identifier for ack tracking. */
  readonly id: string;
}
