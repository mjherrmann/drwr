/**
 * Op_Buffer: coalesces rapid-fire `set` Ops for the same path and filters
 * sub-pixel numeric noise before flushing to the network layer.
 *
 * Coalescing: same-path `set` Ops within a 100ms window → keep highest-ts only.
 * Noise filter: numeric `set` where |delta| < epsilon (default 0.5) → discard.
 * Flush triggers: timer expiry OR arrival of a non-coalescable Op (insert/delete).
 * Chunking: partitions flushed Ops into ≤28KB Wire_Chunks preserving causal order.
 */

import type { CrdtOp, SetOp, WireChunk } from "./crdtOps";
import { splitOversizedOp } from "./splitOversizedOp";

/** Maximum Wire_Chunk payload in UTF-8 bytes (28KB). */
export const MAX_CHUNK_BYTES = 28 * 1024;

/** Initial retry delay in ms. */
export const RETRY_BASE_MS = 200;

/** Maximum retry delay in ms. */
export const RETRY_MAX_MS = 30_000;

/** Maximum retry attempts before permanent failure. */
export const RETRY_MAX_ATTEMPTS = 10;

/** Event emitted when a chunk permanently fails after max retries. */
export interface PermanentFailureEvent {
  readonly chunkId: string;
  readonly attempts: number;
  readonly chunk: WireChunk;
}

/** Internal entry tracking a chunk in the retry queue. */
interface RetryEntry {
  readonly chunk: WireChunk;
  attempts: number;
  timer: ReturnType<typeof setTimeout> | null;
  /** True when max retries exhausted but chunk kept for reconnect recovery. */
  permanentlyFailed: boolean;
}

/** Options for constructing an OpBuffer. */
export interface OpBufferOptions {
  /** Called with each Wire_Chunk ready for transmission. */
  readonly onFlush: (chunk: WireChunk) => void;
  /** Called when a single Op exceeds 28KB and cannot be transmitted. */
  readonly onOversizedOp?: (op: CrdtOp, byteLength: number) => void;
  /** Called when a chunk permanently fails after max retry attempts. */
  readonly onPermanentFailure?: (event: PermanentFailureEvent) => void;
  /** Coalescing window in ms (default 100). */
  readonly coalesceMs?: number;
  /** Noise filter epsilon for numeric set values (default 0.5). */
  readonly epsilon?: number;
}

/** Entity key extracted from an Op's path (first two segments, e.g. "/nodes/n1"). */
function entityKey(op: CrdtOp): string {
  // Insert/delete use path="/nodes" (collection) + separate `id` — group with
  // field-level sets on the same entry so insert always sorts with its deps.
  if (op.op === "insert" || op.op === "delete") {
    const collection = op.path.startsWith("/") ? op.path.slice(1) : op.path;
    return `${collection}/${op.id}`;
  }
  const parts = op.path.split("/");
  // Paths look like "/nodes/n1/bounds/x" → ["", "nodes", "n1", ...]
  return parts.length >= 3 ? `${parts[1]}/${parts[2]}` : op.path;
}

/** Prefer insert → set → delete when timestamps tie (causal: create before mutate). */
function opKindOrder(kind: CrdtOp["op"]): number {
  switch (kind) {
    case "insert":
      return 0;
    case "set":
      return 1;
    case "delete":
      return 2;
  }
}

/** Generate a unique chunk ID using a monotonic counter. */
let chunkCounter = 0;
function nextChunkId(): string {
  return `chunk-${++chunkCounter}-${Date.now()}`;
}

/** Get the maximum op timestamp in a WireChunk. */
function maxOpTimestamp(chunk: WireChunk): number {
  let max = 0;
  for (const op of chunk.ops) {
    if (op.ts > max) {
      max = op.ts;
    }
  }
  return max;
}

/**
 * Partition Ops into Wire_Chunks of at most MAX_CHUNK_BYTES serialized JSON each.
 * Preserves causal order: Ops for the same entity are grouped and ordered by ts.
 * Returns oversized Ops separately for error handling.
 */
export function chunkOps(ops: readonly CrdtOp[]): {
  chunks: WireChunk[];
  oversized: Array<{ op: CrdtOp; byteLength: number }>;
} {
  if (ops.length === 0) {
    return { chunks: [], oversized: [] };
  }

  // Sort ops: group by entity, then by timestamp, then structural-before-set
  // so an insert always precedes field sets for the same node (image chunking).
  const sorted = [...ops].sort((a, b) => {
    const entityA = entityKey(a);
    const entityB = entityKey(b);
    if (entityA !== entityB) {
      return entityA < entityB ? -1 : 1;
    }
    if (a.ts !== b.ts) {
      return a.ts - b.ts;
    }
    return opKindOrder(a.op) - opKindOrder(b.op);
  });

  const chunks: WireChunk[] = [];
  const oversized: Array<{ op: CrdtOp; byteLength: number }> = [];

  let currentOps: CrdtOp[] = [];
  let currentSize = estimateChunkOverhead();

  for (const op of sorted) {
    const opSize = utf8ByteLength(JSON.stringify(op));

    // Check if single Op is oversized
    const singleChunkSize = estimateChunkOverhead() + opSize + 1; // +1 for comma
    if (singleChunkSize > MAX_CHUNK_BYTES) {
      oversized.push({ op, byteLength: singleChunkSize });
      continue;
    }

    // Check if adding this Op would exceed chunk limit
    const separatorSize = currentOps.length > 0 ? 1 : 0; // comma between ops
    if (currentSize + opSize + separatorSize > MAX_CHUNK_BYTES) {
      // Flush current chunk
      if (currentOps.length > 0) {
        chunks.push({ ops: currentOps, id: nextChunkId() });
      }
      currentOps = [op];
      currentSize = estimateChunkOverhead() + opSize;
    } else {
      currentOps.push(op);
      currentSize += opSize + separatorSize;
    }
  }

  // Flush remaining
  if (currentOps.length > 0) {
    chunks.push({ ops: currentOps, id: nextChunkId() });
  }

  return { chunks, oversized };
}

/**
 * Estimate the fixed overhead of a WireChunk JSON wrapper:
 * `{"ops":[...],"id":"chunk-XXXX-1234567890123"}` — approximately 50 bytes.
 */
function estimateChunkOverhead(): number {
  // Conservative estimate for `{"ops":[],"id":"chunk-XXXXX-XXXXXXXXXXXXX"}`
  return 60;
}

/** Compute UTF-8 byte length of a string. */
function utf8ByteLength(str: string): number {
  // TextEncoder is available in all modern environments
  return new TextEncoder().encode(str).byteLength;
}

/**
 * Buffers outgoing CrdtOps, coalescing rapid same-path sets and filtering noise.
 * On flush, partitions Ops into Wire_Chunks ≤ 28KB and emits them via onFlush.
 */
export class OpBuffer {
  private readonly pending: Map<string, CrdtOp> = new Map();
  private readonly pendingStructural: CrdtOp[] = [];
  private readonly lastSentValues: Map<string, unknown> = new Map();
  private readonly retryQueue: Map<string, RetryEntry> = new Map();
  /** Chunks waiting to send until the in-flight chunk is acked (causal wire order). */
  private readonly sendQueue: WireChunk[] = [];
  private inFlightChunkId: string | null = null;
  private coalesceTimer: ReturnType<typeof setTimeout> | null = null;
  private structuralFlushScheduled = false;
  private readonly onFlushCb: (chunk: WireChunk) => void;
  private readonly onOversizedOp: ((op: CrdtOp, byteLength: number) => void) | undefined;
  private readonly onPermanentFailureCb: ((event: PermanentFailureEvent) => void) | undefined;
  private readonly coalesceMs: number;
  private readonly epsilon: number;
  private ackWatermark = 0;

  constructor(options: OpBufferOptions) {
    this.onFlushCb = options.onFlush;
    this.onOversizedOp = options.onOversizedOp;
    this.onPermanentFailureCb = options.onPermanentFailure;
    this.coalesceMs = options.coalesceMs ?? 100;
    this.epsilon = options.epsilon ?? 0.5;
  }

  /**
   * Submit Ops into the buffer. `set` Ops are coalesced on a timer;
   * `insert`/`delete` (structural) Ops are debounced via microtask so that
   * rapid-fire structural changes (template placement, paste, clone) are
   * batched into a single WireChunk rather than N concurrent requests.
   */
  submit(ops: readonly CrdtOp[]): void {
    for (const op of ops) {
      if (op.op === "set") {
        this.submitSet(op);
      } else {
        // Flush any pending coalesced sets before structural ops (causal order).
        this.flushPending();
        this.pendingStructural.push(op);
        this.scheduleStructuralFlush();
      }
    }
  }

  /** Force-flush all pending coalesced Ops and structural Ops immediately. */
  flush(): void {
    this.flushPending();
    this.flushStructural();
  }

  /**
   * Acknowledge a successfully transmitted chunk by ID.
   * Removes the chunk from the retry queue (cancelling any pending retry timer)
   * and releases the next queued Wire_Chunk (insert-before-sets causal order).
   */
  ackChunk(chunkId: string): void {
    const entry = this.retryQueue.get(chunkId);
    if (entry) {
      if (entry.timer !== null) {
        clearTimeout(entry.timer);
      }
      this.retryQueue.delete(chunkId);
    }
    if (this.inFlightChunkId === chunkId) {
      this.inFlightChunkId = null;
      this.pumpSendQueue();
    }
  }

  /**
   * Fail the currently in-flight Wire_Chunk when the gateway returns an error
   * without a JSON-RPC `id` (e.g. API Gateway `{message:"Internal server error"}`).
   * Returns the failed chunk id, or null if nothing was in flight.
   */
  failInFlightChunk(): string | null {
    const chunkId = this.inFlightChunkId;
    if (chunkId === null) return null;
    this.failChunk(chunkId);
    return chunkId;
  }

  /** Current in-flight chunk id (null when send queue is idle). */
  getInFlightChunkId(): string | null {
    return this.inFlightChunkId;
  }

  /**
   * Soft-defer an in-flight chunk (e.g. durable room cold-start) without
   * counting toward {@link RETRY_MAX_ATTEMPTS}. Re-emits after a short delay.
   */
  deferChunk(chunkId: string, delayMs: number = RETRY_BASE_MS): void {
    const entry = this.retryQueue.get(chunkId);
    if (!entry) return;
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
    }
    entry.timer = setTimeout(() => {
      entry.timer = null;
      this.onFlushCb(entry.chunk);
    }, delayMs);
  }

  /**
   * Record that a chunk transmission failed (transport error or server 5xx).
   * Re-queues the chunk for retry with exponential backoff.
   * After RETRY_MAX_ATTEMPTS failures, emits a permanent-failure event and
   * advances the send queue so later chunks are not blocked forever.
   */
  failChunk(chunkId: string): void {
    let entry = this.retryQueue.get(chunkId);
    if (!entry) {
      // This shouldn't normally happen — the chunk may already have been acked
      return;
    }

    entry.attempts += 1;

    if (entry.attempts >= RETRY_MAX_ATTEMPTS) {
      // Permanent failure — keep chunk for reconnect recovery but stop active retries.
      if (entry.timer !== null) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      entry.permanentlyFailed = true;
      if (this.onPermanentFailureCb) {
        this.onPermanentFailureCb({
          chunkId,
          attempts: entry.attempts,
          chunk: entry.chunk,
        });
      }
      // Unblock later Wire_Chunks (e.g. image field sets after a failed insert).
      if (this.inFlightChunkId === chunkId) {
        this.inFlightChunkId = null;
        this.pumpSendQueue();
      }
      return;
    }

    // Schedule retry with exponential backoff: 200ms * 2^(attempts-1), capped at 30s
    const delay = Math.min(RETRY_BASE_MS * Math.pow(2, entry.attempts - 1), RETRY_MAX_MS);
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
    }
    entry.timer = setTimeout(() => {
      entry!.timer = null;
      // Re-emit chunk for transmission (still the in-flight chunk)
      this.onFlushCb(entry!.chunk);
    }, delay);
  }

  /**
   * Advance the ack watermark. Removes all retry-queue entries whose
   * max op timestamp ≤ ackClock (those chunks are confirmed delivered).
   */
  onAck(ackClock: number): void {
    if (ackClock <= this.ackWatermark) {
      return;
    }
    this.ackWatermark = ackClock;

    let releasedInFlight = false;
    for (const [chunkId, entry] of this.retryQueue) {
      const maxTs = maxOpTimestamp(entry.chunk);
      if (maxTs <= ackClock) {
        if (entry.timer !== null) {
          clearTimeout(entry.timer);
        }
        this.retryQueue.delete(chunkId);
        if (this.inFlightChunkId === chunkId) {
          this.inFlightChunkId = null;
          releasedInFlight = true;
        }
      }
    }
    if (releasedInFlight) {
      this.pumpSendQueue();
    }
  }

  /** Current ack watermark value. */
  getAckWatermark(): number {
    return this.ackWatermark;
  }

  /** Number of chunks currently in the retry queue. */
  getRetryQueueSize(): number {
    return this.retryQueue.size;
  }

  /** True when a Wire_Chunk is in-flight or still actively queued/retrying. */
  hasPendingSends(): boolean {
    if (this.inFlightChunkId !== null || this.sendQueue.length > 0) return true;
    for (const entry of this.retryQueue.values()) {
      if (!entry.permanentlyFailed) return true;
    }
    return false;
  }

  /** Number of chunks that have exhausted retries but are retained for reconnect recovery. */
  getPermanentlyFailedCount(): number {
    let count = 0;
    for (const entry of this.retryQueue.values()) {
      if (entry.permanentlyFailed) count += 1;
    }
    return count;
  }

  /**
   * Return all unacknowledged Ops (from pending coalesce buffer + structural buffer + retry queue).
   * Used by resync to replay local edits on top of a remote snapshot.
   */
  getUnacknowledgedOps(): readonly CrdtOp[] {
    const ops: CrdtOp[] = [];
    // Include pending coalesced set ops not yet flushed
    for (const op of this.pending.values()) {
      ops.push(op);
    }
    // Include pending structural ops not yet flushed
    for (const op of this.pendingStructural) {
      ops.push(op);
    }
    // Retry queue holds every flushed Wire_Chunk (in-flight and send-queued).
    // Do not also walk sendQueue — those chunks are already in retryQueue.
    for (const entry of this.retryQueue.values()) {
      for (const op of entry.chunk.ops) {
        ops.push(op);
      }
    }
    // Sort by timestamp for causal ordering
    ops.sort((a, b) => a.ts - b.ts);
    return ops;
  }

  /**
   * Re-send all unacknowledged Ops on reconnection.
   * Flushes any pending coalesced Ops, then re-emits every chunk in the retry queue
   * immediately (cancelling existing backoff timers and resetting permanently-failed
   * chunks). Safe because Ops are idempotent and commutative — duplicate delivery
   * causes no harm.
   */
  resendUnacknowledged(): void {
    // 1. Flush any pending coalesced and structural ops so they enter the retry queue
    this.flushPending();
    this.flushStructural();

    // 2. Rebuild a causal send pipeline: in-flight first (if any), then queued,
    //    then any other retry-queue chunks not already listed.
    const ordered: WireChunk[] = [];
    const seen = new Set<string>();
    if (this.inFlightChunkId !== null) {
      const inFlight = this.retryQueue.get(this.inFlightChunkId);
      if (inFlight !== undefined) {
        ordered.push(inFlight.chunk);
        seen.add(inFlight.chunk.id);
      }
    }
    for (const chunk of this.sendQueue) {
      if (!seen.has(chunk.id)) {
        ordered.push(chunk);
        seen.add(chunk.id);
      }
    }
    for (const entry of this.retryQueue.values()) {
      if (!seen.has(entry.chunk.id)) {
        ordered.push(entry.chunk);
        seen.add(entry.chunk.id);
      }
    }

    this.sendQueue.length = 0;
    this.inFlightChunkId = null;

    for (const entry of this.retryQueue.values()) {
      if (entry.timer !== null) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      entry.attempts = 0;
      entry.permanentlyFailed = false;
    }

    for (const chunk of ordered) {
      this.enqueueSend(chunk);
    }
  }

  /** Dispose timers to prevent leaks. */
  dispose(): void {
    this.clearTimer();
    // Clear all retry timers
    for (const entry of this.retryQueue.values()) {
      if (entry.timer !== null) {
        clearTimeout(entry.timer);
      }
    }
    this.retryQueue.clear();
    this.sendQueue.length = 0;
    this.inFlightChunkId = null;
  }

  // --- Private ---

  private submitSet(op: SetOp): void {
    if (this.isNoise(op)) {
      return;
    }

    const existing = this.pending.get(op.path);
    if (existing && existing.op === "set") {
      // Keep the Op with the higher timestamp
      if (op.ts > existing.ts) {
        this.pending.set(op.path, op);
      }
    } else {
      this.pending.set(op.path, op);
    }

    this.restartTimer();
  }

  /**
   * Returns true if the Op is sub-pixel noise: a numeric set where the delta
   * from the last sent value is below epsilon.
   */
  private isNoise(op: SetOp): boolean {
    const lastValue = this.lastSentValues.get(op.path);
    if (typeof op.value === "number" && typeof lastValue === "number") {
      return Math.abs(op.value - lastValue) < this.epsilon;
    }
    return false;
  }

  private flushPending(): void {
    this.clearTimer();

    if (this.pending.size === 0) {
      return;
    }

    const ops = Array.from(this.pending.values());
    this.pending.clear();

    // Update lastSentValues for noise filtering on future submissions
    for (const op of ops) {
      if (op.op === "set") {
        this.lastSentValues.set(op.path, op.value);
      }
    }

    this.emitChunks(ops);
  }

  /** Partition ops into Wire_Chunks and emit them, rejecting oversized ops. */
  private emitChunks(ops: readonly CrdtOp[]): void {
    // First pass: try to rewrite oversized full-node ops (e.g. image data-URLs)
    // into a stripped structural op + per-chunk field sets that fit the wire limit.
    const expanded: CrdtOp[] = [];
    for (const op of ops) {
      const opSize = utf8ByteLength(JSON.stringify(op));
      const singleChunkSize = estimateChunkOverhead() + opSize + 1;
      if (singleChunkSize > MAX_CHUNK_BYTES) {
        const split = splitOversizedOp(op);
        if (split !== null && split.length > 0) {
          for (const part of split) {
            expanded.push(part);
          }
          continue;
        }
      }
      expanded.push(op);
    }

    const { chunks, oversized } = chunkOps(expanded);

    for (const { op, byteLength } of oversized) {
      if (this.onOversizedOp) {
        this.onOversizedOp(op, byteLength);
      }
    }

    for (const chunk of chunks) {
      // Track in retry queue (0 attempts until first failure)
      this.retryQueue.set(chunk.id, {
        chunk,
        attempts: 0,
        timer: null,
        permanentlyFailed: false,
      });
      this.enqueueSend(chunk);
    }
  }

  /**
   * Send at most one Wire_Chunk at a time. Image insert + srcChunk sets often
   * span multiple ≤28KB chunks; sending them concurrently lets the server apply
   * field sets before the insert → ParentNotFound.
   */
  private enqueueSend(chunk: WireChunk): void {
    if (this.inFlightChunkId === null) {
      this.inFlightChunkId = chunk.id;
      this.onFlushCb(chunk);
      return;
    }
    this.sendQueue.push(chunk);
  }

  private pumpSendQueue(): void {
    if (this.inFlightChunkId !== null) return;
    const next = this.sendQueue.shift();
    if (next === undefined) return;
    this.inFlightChunkId = next.id;
    this.onFlushCb(next);
  }

  private restartTimer(): void {
    this.clearTimer();
    this.coalesceTimer = setTimeout(() => {
      this.coalesceTimer = null;
      this.flushPending();
    }, this.coalesceMs);
  }

  private clearTimer(): void {
    if (this.coalesceTimer !== null) {
      clearTimeout(this.coalesceTimer);
      this.coalesceTimer = null;
    }
  }

  /**
   * Schedule a microtask to flush accumulated structural ops. Multiple
   * insert/delete ops arriving in the same microtask (e.g. from one
   * commitBatch producing N node:added events) are batched into a single
   * WireChunk — avoids N concurrent ops.apply requests racing the server.
   */
  private scheduleStructuralFlush(): void {
    if (this.structuralFlushScheduled) return;
    this.structuralFlushScheduled = true;
    queueMicrotask(() => {
      this.structuralFlushScheduled = false;
      this.flushStructural();
    });
  }

  private flushStructural(): void {
    if (this.pendingStructural.length === 0) return;
    const ops = this.pendingStructural.splice(0);
    this.emitChunks(ops);
  }
}
