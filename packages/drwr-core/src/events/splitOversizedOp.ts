/**
 * Split a single oversized CrdtOp (typically a full-node insert/set with a large
 * `data.src` image data-URL) into a stripped structural op plus field-level chunk
 * sets that each fit under MAX_CHUNK_BYTES.
 *
 * API Gateway WebSocket frames cap at 32KB; Wire_Chunks stay ≤ 28KB. A 100KB
 * data-URL cannot ride in one op — without splitting, OpBuffer drops it and
 * peers never receive image (or other large adapter) content.
 */

import type { CrdtOp, InsertOp, SetOp } from "./crdtOps";

/** Must match `MAX_CHUNK_BYTES` in opBuffer (API Gateway WS ≤ 32KB). */
const MAX_CHUNK_BYTES = 28 * 1024;

/** Leave headroom for path / ts / peer / JSON wrapper around each chunk string. */
export const MAX_CHUNK_STRING_BYTES = 16 * 1024;

const SRC_CHUNK_PREFIX = "srcChunk";
const SRC_CHUNK_COUNT_KEY = "srcChunkCount";

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).byteLength;
}

function estimateOpBytes(op: CrdtOp): number {
  // Match OpBuffer.chunkOps overhead estimate (~60) + serialized op.
  return 60 + utf8ByteLength(JSON.stringify(op)) + 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isThinAssetSrc(src: string): boolean {
  return src.startsWith("drwr-asset://");
}

/** Node id from `/nodes/<id>` or `/nodes/<id>/...`; null for collection-only paths. */
function nodeIdFromPath(path: string): string | null {
  const parts = path.split("/").filter((p) => p.length > 0);
  if (parts[0] !== "nodes" || parts.length < 2) return null;
  return parts[1]!;
}

/**
 * Split `text` into UTF-8–safe chunks each ≤ maxBytes.
 * Walks by code units but backs off when a slice exceeds maxBytes (rare for ASCII
 * data-URLs; safe for any Unicode).
 */
export function splitUtf8String(text: string, maxBytes: number): string[] {
  if (text.length === 0) return [];
  if (utf8ByteLength(text) <= maxBytes) return [text];

  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + maxBytes);
    while (end > start && utf8ByteLength(text.slice(start, end)) > maxBytes) {
      end -= 1;
    }
    if (end <= start) {
      // Single code point larger than maxBytes — still emit it (caller will reject).
      end = start + 1;
    }
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

/**
 * Reassemble a data-URL (or other string) previously split into `srcChunkN` fields.
 * Returns null when chunk metadata is absent.
 */
export function reassembleSrcChunks(data: Record<string, unknown>): string | null {
  const count = data[SRC_CHUNK_COUNT_KEY];
  if (typeof count !== "number" || !Number.isFinite(count) || count <= 0) {
    return null;
  }
  const n = Math.floor(count);
  let out = "";
  for (let i = 0; i < n; i += 1) {
    const part = data[`${SRC_CHUNK_PREFIX}${i}`];
    if (typeof part !== "string") return null;
    out += part;
  }
  return out;
}

/**
 * Strip large `data.src` from a node-shaped value and produce follow-up set ops
 * for each chunk. Returns null when the op does not need / cannot be split.
 */
export function splitOversizedOp(op: CrdtOp): CrdtOp[] | null {
  if (estimateOpBytes(op) <= MAX_CHUNK_BYTES) {
    return null;
  }

  if (op.op === "insert") {
    return splitInsertOp(op);
  }
  if (op.op === "set") {
    return splitSetOp(op);
  }
  return null;
}

function splitInsertOp(op: InsertOp): CrdtOp[] | null {
  if (!isRecord(op.value)) return null;
  const nodeId = op.id;
  const split = splitNodeValue(op.value, nodeId, op.ts, op.peer);
  if (split === null) return null;

  const strippedInsert: InsertOp = {
    ...op,
    value: split.strippedValue,
  };
  if (estimateOpBytes(strippedInsert) > MAX_CHUNK_BYTES) {
    return null;
  }
  return [strippedInsert, ...split.chunkOps];
}

function splitSetOp(op: SetOp): CrdtOp[] | null {
  if (!isRecord(op.value)) return null;

  const nodeId = nodeIdFromPath(op.path);
  if (nodeId === null) return null;

  // Full-node set at `/nodes/<id>` or data-object set at `/nodes/<id>/data`.
  const pathParts = op.path.split("/").filter((p) => p.length > 0);
  const isDataPath = pathParts.length === 3 && pathParts[2] === "data";
  const isNodePath = pathParts.length === 2;

  if (!isNodePath && !isDataPath) {
    // Single large leaf (e.g. `/nodes/id/data/src`) — chunk at that path's parent.
    if (pathParts.length >= 4 && pathParts[2] === "data" && pathParts[3] === "src") {
      return splitSrcLeafSet(op, nodeId);
    }
    return null;
  }

  const split = isDataPath
    ? splitDataValue(op.value, nodeId, op.ts, op.peer)
    : splitNodeValue(op.value, nodeId, op.ts, op.peer);
  if (split === null) return null;

  const strippedSet: SetOp = {
    ...op,
    value: split.strippedValue,
  };
  if (estimateOpBytes(strippedSet) > MAX_CHUNK_BYTES) {
    return null;
  }
  return [strippedSet, ...split.chunkOps];
}

function splitSrcLeafSet(op: SetOp, nodeId: string): CrdtOp[] | null {
  if (typeof op.value !== "string") return null;
  if (isThinAssetSrc(op.value)) return null;
  const chunks = splitUtf8String(op.value, MAX_CHUNK_STRING_BYTES);
  if (chunks.length <= 1 && estimateOpBytes(op) <= MAX_CHUNK_BYTES) {
    return null;
  }

  const chunkOps: CrdtOp[] = [];
  chunkOps.push({
    op: "set",
    path: `/nodes/${nodeId}/data/${SRC_CHUNK_COUNT_KEY}`,
    value: chunks.length,
    ts: op.ts,
    peer: op.peer,
  });
  for (let i = 0; i < chunks.length; i += 1) {
    const chunkOp: SetOp = {
      op: "set",
      path: `/nodes/${nodeId}/data/${SRC_CHUNK_PREFIX}${i}`,
      value: chunks[i]!,
      ts: op.ts,
      peer: op.peer,
    };
    if (estimateOpBytes(chunkOp) > MAX_CHUNK_BYTES) {
      return null;
    }
    chunkOps.push(chunkOp);
  }
  // Clear monolithic src so peers don't keep a stale partial.
  chunkOps.push({
    op: "set",
    path: `/nodes/${nodeId}/data/src`,
    value: "",
    ts: op.ts,
    peer: op.peer,
  });
  return chunkOps;
}

interface SplitResult {
  readonly strippedValue: Record<string, unknown>;
  readonly chunkOps: readonly CrdtOp[];
}

function splitNodeValue(
  value: Record<string, unknown>,
  nodeId: string,
  baseTs: number,
  peer: string,
): SplitResult | null {
  const data = value.data;
  if (!isRecord(data)) return null;
  const dataSplit = splitDataValue(data, nodeId, baseTs, peer);
  if (dataSplit === null) return null;
  return {
    strippedValue: { ...value, data: dataSplit.strippedValue },
    chunkOps: dataSplit.chunkOps,
  };
}

function splitDataValue(
  data: Record<string, unknown>,
  nodeId: string,
  baseTs: number,
  peer: string,
): SplitResult | null {
  const src = data.src;
  if (typeof src !== "string" || src.length === 0) return null;
  // Thin Asset_Reference payloads stay on `src` — never srcChunk* (Req 9.1–9.2).
  if (isThinAssetSrc(src)) return null;
  if (utf8ByteLength(src) <= MAX_CHUNK_STRING_BYTES) return null;

  const chunks = splitUtf8String(src, MAX_CHUNK_STRING_BYTES);
  if (chunks.length === 0) return null;

  const strippedData: Record<string, unknown> = { ...data };
  delete strippedData.src;
  // Drop any prior chunk keys before rewriting.
  for (const key of Object.keys(strippedData)) {
    if (key === SRC_CHUNK_COUNT_KEY || key.startsWith(SRC_CHUNK_PREFIX)) {
      delete strippedData[key];
    }
  }
  strippedData[SRC_CHUNK_COUNT_KEY] = chunks.length;

  const chunkOps: CrdtOp[] = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const chunkOp: SetOp = {
      op: "set",
      path: `/nodes/${nodeId}/data/${SRC_CHUNK_PREFIX}${i}`,
      value: chunks[i]!,
      // Same ts as parent op: distinct field paths have independent LWW meta.
      ts: baseTs,
      peer,
    };
    if (estimateOpBytes(chunkOp) > MAX_CHUNK_BYTES) {
      return null;
    }
    chunkOps.push(chunkOp);
  }

  return { strippedValue: strippedData, chunkOps };
}
