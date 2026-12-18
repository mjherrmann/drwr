/**
 * Wire format utilities for `ops.apply` (JSON-RPC request) and
 * `ops.notify` (JSON-RPC notification) messages.
 *
 * Serializes outgoing Wire_Chunks into JSON-RPC 2.0 requests,
 * parses server ack responses, and handles incoming `ops.notify` notifications.
 */

import type { CrdtOp, WireChunk } from "./crdtOps";

// ─── Wire message types ───────────────────────────────────────────────────────

/** JSON-RPC 2.0 request for `ops.apply` (client → server). */
export interface OpsApplyRequest {
  readonly jsonrpc: "2.0";
  readonly id: string;
  readonly method: "ops.apply";
  readonly params: { readonly ops: readonly CrdtOp[] };
}

/** JSON-RPC 2.0 success response for `ops.apply` (server → client). */
export interface OpsApplyResponse {
  readonly jsonrpc: "2.0";
  readonly id: string;
  readonly result: {
    readonly ok: boolean;
    readonly ackClock: number;
    /** Authoritative Lamport clock on the server after apply. Used for divergence detection. */
    readonly serverClock?: number;
  };
}

/** JSON-RPC 2.0 notification for `ops.notify` (server → peers). */
export interface OpsNotifyMessage {
  readonly jsonrpc: "2.0";
  readonly method: "ops.notify";
  readonly params: { readonly ops: readonly CrdtOp[] };
}

// ─── Serialization ────────────────────────────────────────────────────────────

/**
 * Serialize a WireChunk as a JSON-RPC 2.0 `ops.apply` request string.
 * Uses the chunk ID as the JSON-RPC request ID for ack correlation.
 */
export function serializeOpsApply(chunk: WireChunk): string {
  const request: OpsApplyRequest = {
    jsonrpc: "2.0",
    id: chunk.id,
    method: "ops.apply",
    params: { ops: chunk.ops },
  };
  return JSON.stringify(request);
}

// ─── Parsing ──────────────────────────────────────────────────────────────────

/**
 * Parse a JSON-RPC response for `ops.apply` into the ack result.
 * Throws on invalid format or error response.
 */
export function parseOpsApplyResponse(json: string): { ok: boolean; ackClock: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error(
      `parseOpsApplyResponse: invalid JSON — expected ops.apply ack response, got unparseable input`,
    );
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new Error(
      `parseOpsApplyResponse: expected JSON object, got ${typeof parsed}`,
    );
  }

  const msg = parsed as Record<string, unknown>;

  if (msg.jsonrpc !== "2.0") {
    throw new Error(
      `parseOpsApplyResponse: missing or invalid 'jsonrpc' field — expected "2.0"`,
    );
  }

  // Check for JSON-RPC error response
  if ("error" in msg && msg.error !== undefined) {
    const err = msg.error as Record<string, unknown>;
    const code = typeof err.code === "number" ? err.code : -1;
    const message = typeof err.message === "string" ? err.message : "unknown server error";
    throw new Error(
      `parseOpsApplyResponse: server returned error (code ${code}): ${message}`,
    );
  }

  if (!("result" in msg) || typeof msg.result !== "object" || msg.result === null) {
    throw new Error(
      `parseOpsApplyResponse: missing 'result' field in response`,
    );
  }

  const result = msg.result as Record<string, unknown>;
  if (typeof result.ok !== "boolean") {
    throw new Error(
      `parseOpsApplyResponse: 'result.ok' must be a boolean, got ${typeof result.ok}`,
    );
  }
  if (typeof result.ackClock !== "number") {
    throw new Error(
      `parseOpsApplyResponse: 'result.ackClock' must be a number, got ${typeof result.ackClock}`,
    );
  }

  return { ok: result.ok, ackClock: result.ackClock };
}

/**
 * Parse an incoming `ops.notify` JSON-RPC notification into its Op array.
 * Throws on invalid format.
 */
export function parseOpsNotify(json: string): CrdtOp[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error(
      `parseOpsNotify: invalid JSON — expected ops.notify notification, got unparseable input`,
    );
  }

  if (!isOpsNotify(parsed)) {
    throw new Error(
      `parseOpsNotify: message is not a valid ops.notify notification — expected method "ops.notify" with params.ops array`,
    );
  }

  return (parsed as OpsNotifyMessage).params.ops as CrdtOp[];
}

/**
 * Type guard: returns true if the message is a valid `ops.notify` JSON-RPC notification.
 */
export function isOpsNotify(msg: unknown): msg is OpsNotifyMessage {
  if (typeof msg !== "object" || msg === null) {
    return false;
  }

  const obj = msg as Record<string, unknown>;

  if (obj.jsonrpc !== "2.0") {
    return false;
  }

  if (obj.method !== "ops.notify") {
    return false;
  }

  // Must not have an `id` field (notifications don't have IDs)
  if ("id" in obj && obj.id !== undefined) {
    return false;
  }

  if (typeof obj.params !== "object" || obj.params === null) {
    return false;
  }

  const params = obj.params as Record<string, unknown>;
  return Array.isArray(params.ops);
}
