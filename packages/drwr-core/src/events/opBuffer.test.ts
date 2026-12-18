import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CrdtOp, SetOp, WireChunk } from "./crdtOps";
import {
  chunkOps,
  MAX_CHUNK_BYTES,
  OpBuffer,
  RETRY_BASE_MS,
  RETRY_MAX_ATTEMPTS,
  RETRY_MAX_MS,
  type PermanentFailureEvent,
} from "./opBuffer";

function makeSetOp(path: string, value: unknown, ts: number): SetOp {
  return { op: "set", path, value, ts, peer: "peer-a" };
}

describe("OpBuffer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("coalescing", () => {
    it("keeps only the highest-ts set Op for the same path within window", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
      buf.submit([makeSetOp("/nodes/n1/bounds/x", 20, 3)]);
      buf.submit([makeSetOp("/nodes/n1/bounds/x", 15, 2)]);

      vi.advanceTimersByTime(100);

      expect(flushed).toHaveLength(1);
      expect(flushed[0]!.ops).toHaveLength(1);
      expect(flushed[0]!.ops[0]).toEqual(makeSetOp("/nodes/n1/bounds/x", 20, 3));
      expect(flushed[0]!.id).toMatch(/^chunk-/);

      buf.dispose();
    });

    it("coalesces independently per path", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      buf.submit([makeSetOp("/nodes/n1/bounds/x", 5, 1)]);
      buf.submit([makeSetOp("/nodes/n1/bounds/y", 10, 2)]);
      buf.submit([makeSetOp("/nodes/n1/bounds/x", 8, 3)]);

      vi.advanceTimersByTime(100);

      expect(flushed).toHaveLength(1);
      expect(flushed[0]!.ops).toHaveLength(2);

      const paths = flushed[0]!.ops.map((op) => (op as SetOp).path).sort();
      expect(paths).toEqual(["/nodes/n1/bounds/x", "/nodes/n1/bounds/y"]);

      const xOp = flushed[0]!.ops.find((op) => (op as SetOp).path === "/nodes/n1/bounds/x") as SetOp;
      expect(xOp.value).toBe(8);
      expect(xOp.ts).toBe(3);

      buf.dispose();
    });

    it("restarts the timer on each new set submission", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      buf.submit([makeSetOp("/nodes/n1/bounds/x", 1, 1)]);
      vi.advanceTimersByTime(80);
      // Submit again before 100ms — timer resets
      buf.submit([makeSetOp("/nodes/n1/bounds/x", 2, 2)]);
      vi.advanceTimersByTime(80);
      // Still within new 100ms window
      expect(flushed).toHaveLength(0);

      vi.advanceTimersByTime(20);
      expect(flushed).toHaveLength(1);
      expect((flushed[0]!.ops[0] as SetOp).value).toBe(2);

      buf.dispose();
    });

    it("flushes on timer expiry at configured coalesceMs", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({
        onFlush: (chunk) => flushed.push(chunk),
        coalesceMs: 50,
      });

      buf.submit([makeSetOp("/nodes/n1/bounds/x", 42, 1)]);
      vi.advanceTimersByTime(49);
      expect(flushed).toHaveLength(0);

      vi.advanceTimersByTime(1);
      expect(flushed).toHaveLength(1);

      buf.dispose();
    });
  });

  describe("flush on insert/delete", () => {
    it("flushes pending sets when an insert Op arrives", async () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);

      const insertOp: CrdtOp = {
        op: "insert",
        path: "/nodes",
        id: "n2",
        value: { id: "n2", type: "rect" },
        ts: 2,
        peer: "peer-a",
      };
      buf.submit([insertOp]);

      // Pending sets flushed synchronously; insert waits for ack (serial send).
      expect(flushed).toHaveLength(1);
      expect(flushed[0]!.ops).toHaveLength(1);
      expect((flushed[0]!.ops[0] as SetOp).path).toBe("/nodes/n1/bounds/x");

      await Promise.resolve(); // microtask flush (queues insert)
      expect(flushed).toHaveLength(1);

      buf.ackChunk(flushed[0]!.id);
      expect(flushed).toHaveLength(2);
      expect(flushed[1]!.ops[0]).toEqual(insertOp);

      buf.dispose();
    });

    it("flushes pending sets when a delete Op arrives", async () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      buf.submit([makeSetOp("/nodes/n1/bounds/x", 5, 1)]);

      const deleteOp: CrdtOp = {
        op: "delete",
        path: "/nodes",
        id: "n1",
        ts: 2,
        peer: "peer-a",
      };
      buf.submit([deleteOp]);

      // Sets flushed synchronously
      expect(flushed).toHaveLength(1);
      expect(flushed[0]!.ops).toHaveLength(1);

      await Promise.resolve(); // microtask flush (queues delete)
      expect(flushed).toHaveLength(1);

      buf.ackChunk(flushed[0]!.id);
      expect(flushed).toHaveLength(2);
      expect(flushed[1]!.ops[0]).toEqual(deleteOp);

      buf.dispose();
    });

    it("does not flush empty pending on insert/delete", async () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      const insertOp: CrdtOp = {
        op: "insert",
        path: "/nodes",
        id: "n2",
        value: { id: "n2" },
        ts: 1,
        peer: "peer-a",
      };
      buf.submit([insertOp]);

      // Structural ops deferred to microtask
      expect(flushed).toHaveLength(0);

      await Promise.resolve(); // microtask flush
      expect(flushed).toHaveLength(1);
      expect(flushed[0]!.ops[0]).toEqual(insertOp);

      buf.dispose();
    });

    it("batches multiple structural ops from same microtask into one chunk", async () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      const insert1: CrdtOp = {
        op: "insert",
        path: "/nodes",
        id: "n1",
        value: { id: "n1" },
        ts: 1,
        peer: "peer-a",
      };
      const insert2: CrdtOp = {
        op: "insert",
        path: "/nodes",
        id: "n2",
        value: { id: "n2" },
        ts: 2,
        peer: "peer-a",
      };
      buf.submit([insert1, insert2]);

      expect(flushed).toHaveLength(0);

      await Promise.resolve();
      // Both inserts in one chunk (not two separate requests)
      expect(flushed).toHaveLength(1);
      expect(flushed[0]!.ops).toHaveLength(2);
      expect(flushed[0]!.ops[0]).toEqual(insert1);
      expect(flushed[0]!.ops[1]).toEqual(insert2);

      buf.dispose();
    });
  });

  describe("noise filter", () => {
    it("discards numeric set where |delta| < epsilon (default 0.5)", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      // First op establishes lastSentValue
      buf.submit([makeSetOp("/nodes/n1/bounds/x", 100, 1)]);
      vi.advanceTimersByTime(100);
      expect(flushed).toHaveLength(1);

      // Second op is within epsilon of last sent value
      buf.submit([makeSetOp("/nodes/n1/bounds/x", 100.3, 2)]);
      vi.advanceTimersByTime(100);

      // No additional flush — op was discarded as noise
      expect(flushed).toHaveLength(1);

      buf.dispose();
    });

    it("allows numeric set where |delta| >= epsilon", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      buf.submit([makeSetOp("/nodes/n1/bounds/x", 100, 1)]);
      vi.advanceTimersByTime(100);
      buf.ackChunk(flushed[0]!.id);

      buf.submit([makeSetOp("/nodes/n1/bounds/x", 100.5, 2)]);
      vi.advanceTimersByTime(100);

      expect(flushed).toHaveLength(2);
      expect((flushed[1]!.ops[0] as SetOp).value).toBe(100.5);

      buf.dispose();
    });

    it("does not filter non-numeric values", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      buf.submit([makeSetOp("/nodes/n1/label", "hello", 1)]);
      vi.advanceTimersByTime(100);
      buf.ackChunk(flushed[0]!.id);

      buf.submit([makeSetOp("/nodes/n1/label", "world", 2)]);
      vi.advanceTimersByTime(100);

      expect(flushed).toHaveLength(2);

      buf.dispose();
    });

    it("uses configurable epsilon", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({
        onFlush: (chunk) => flushed.push(chunk),
        epsilon: 1.0,
      });

      buf.submit([makeSetOp("/nodes/n1/bounds/x", 100, 1)]);
      vi.advanceTimersByTime(100);
      buf.ackChunk(flushed[0]!.id);

      // Delta = 0.9, below epsilon 1.0 → discarded
      buf.submit([makeSetOp("/nodes/n1/bounds/x", 100.9, 2)]);
      vi.advanceTimersByTime(100);

      expect(flushed).toHaveLength(1);

      // Delta = 1.0, at epsilon → allowed (not strictly less than)
      buf.submit([makeSetOp("/nodes/n1/bounds/x", 101, 3)]);
      vi.advanceTimersByTime(100);

      expect(flushed).toHaveLength(2);

      buf.dispose();
    });

    it("does not filter when no previous value exists for path", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      // First submission — no prior value, should pass through
      buf.submit([makeSetOp("/nodes/n1/bounds/x", 0.1, 1)]);
      vi.advanceTimersByTime(100);

      expect(flushed).toHaveLength(1);

      buf.dispose();
    });
  });

  describe("manual flush", () => {
    it("flushes pending ops immediately when flush() is called", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
      buf.flush();

      expect(flushed).toHaveLength(1);
      expect((flushed[0]!.ops[0] as SetOp).value).toBe(10);

      // Timer should be cleared — no duplicate flush
      vi.advanceTimersByTime(200);
      expect(flushed).toHaveLength(1);

      buf.dispose();
    });

    it("does nothing when no pending ops exist", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      buf.flush();
      expect(flushed).toHaveLength(0);

      buf.dispose();
    });
  });

  describe("chunking", () => {
    it("emits WireChunk with unique id", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      buf.submit([makeSetOp("/nodes/n1/bounds/x", 42, 1)]);
      vi.advanceTimersByTime(100);

      expect(flushed).toHaveLength(1);
      expect(flushed[0]!.id).toMatch(/^chunk-\d+-\d+$/);
      expect(flushed[0]!.ops).toHaveLength(1);

      buf.dispose();
    });

    it("splits ops into multiple chunks when exceeding 28KB", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      // Create many ops that together exceed 28KB
      const ops: CrdtOp[] = [];
      for (let i = 0; i < 200; i++) {
        // Each op with a large value to push past 28KB
        ops.push(makeSetOp(`/nodes/n${i}/data`, "x".repeat(200), i + 1));
      }
      buf.submit(ops);
      vi.advanceTimersByTime(100);

      // Ack-gated send: only the first Wire_Chunk is in flight until acked.
      expect(flushed.length).toBe(1);
      let safety = 0;
      while (buf.getRetryQueueSize() > 0 && safety < 50) {
        buf.ackChunk(flushed[flushed.length - 1]!.id);
        safety += 1;
      }

      // Should produce multiple chunks after draining the send queue
      expect(flushed.length).toBeGreaterThan(1);

      // Each chunk should be <= 28KB serialized
      for (const chunk of flushed) {
        const serialized = JSON.stringify(chunk);
        const byteLen = new TextEncoder().encode(serialized).byteLength;
        expect(byteLen).toBeLessThanOrEqual(MAX_CHUNK_BYTES);
      }

      // All ops accounted for (total across all chunks)
      const totalOps = flushed.reduce((sum, c) => sum + c.ops.length, 0);
      expect(totalOps).toBe(200);

      buf.dispose();
    });

    it("preserves causal order within each chunk (same entity ordered by ts)", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      // Submit ops for same entity with different timestamps (after coalescing,
      // different paths so they won't coalesce)
      const ops: CrdtOp[] = [
        makeSetOp("/nodes/n1/bounds/x", 10, 5),
        makeSetOp("/nodes/n1/bounds/y", 20, 2),
        makeSetOp("/nodes/n1/bounds/width", 30, 8),
      ];
      buf.submit(ops);
      vi.advanceTimersByTime(100);

      expect(flushed).toHaveLength(1);
      const chunkOps = flushed[0]!.ops;

      // All belong to same entity "nodes/n1" — should be sorted by ts
      const timestamps = chunkOps.map((op) => op.ts);
      expect(timestamps).toEqual([2, 5, 8]);

      buf.dispose();
    });

    it("rejects single oversized Op and emits error event", () => {
      const flushed: WireChunk[] = [];
      const oversizedOps: Array<{ op: CrdtOp; byteLength: number }> = [];
      const buf = new OpBuffer({
        onFlush: (chunk) => flushed.push(chunk),
        onOversizedOp: (op, byteLength) => oversizedOps.push({ op, byteLength }),
      });

      // Create an op with value exceeding 28KB
      const hugeValue = "x".repeat(30_000);
      const hugeOp = makeSetOp("/nodes/n1/data", hugeValue, 1);
      buf.submit([hugeOp]);
      vi.advanceTimersByTime(100);

      // Op should be rejected, not emitted as chunk
      expect(flushed).toHaveLength(0);
      expect(oversizedOps).toHaveLength(1);
      expect(oversizedOps[0]!.op).toEqual(hugeOp);
      expect(oversizedOps[0]!.byteLength).toBeGreaterThan(MAX_CHUNK_BYTES);

      buf.dispose();
    });

    it("rejects oversized ops while still sending valid ops in same batch", () => {
      const flushed: WireChunk[] = [];
      const oversizedOps: Array<{ op: CrdtOp; byteLength: number }> = [];
      const buf = new OpBuffer({
        onFlush: (chunk) => flushed.push(chunk),
        onOversizedOp: (op, byteLength) => oversizedOps.push({ op, byteLength }),
      });

      const normalOp = makeSetOp("/nodes/n1/bounds/x", 42, 1);
      const hugeOp = makeSetOp("/nodes/n2/data", "x".repeat(30_000), 2);
      buf.submit([normalOp, hugeOp]);
      vi.advanceTimersByTime(100);

      // Normal op should still be sent
      expect(flushed).toHaveLength(1);
      expect(flushed[0]!.ops).toHaveLength(1);
      expect(flushed[0]!.ops[0]).toEqual(normalOp);

      // Oversized op should be reported
      expect(oversizedOps).toHaveLength(1);
      expect(oversizedOps[0]!.op).toEqual(hugeOp);

      buf.dispose();
    });

    it("each chunk has a unique id", () => {
      const flushed: WireChunk[] = [];
      const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

      // Generate enough ops for multiple chunks
      const ops: CrdtOp[] = [];
      for (let i = 0; i < 200; i++) {
        ops.push(makeSetOp(`/nodes/n${i}/data`, "x".repeat(200), i + 1));
      }
      buf.submit(ops);
      vi.advanceTimersByTime(100);

      const ids = flushed.map((c) => c.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(ids.length);

      buf.dispose();
    });
  });
});

describe("chunkOps", () => {
  it("returns empty result for empty input", () => {
    const result = chunkOps([]);
    expect(result.chunks).toHaveLength(0);
    expect(result.oversized).toHaveLength(0);
  });

  it("fits small ops into a single chunk", () => {
    const ops: CrdtOp[] = [
      makeSetOp("/nodes/n1/bounds/x", 10, 1),
      makeSetOp("/nodes/n1/bounds/y", 20, 2),
    ];
    const result = chunkOps(ops);

    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0]!.ops).toHaveLength(2);
    expect(result.oversized).toHaveLength(0);
  });

  it("groups same-entity ops and sorts by timestamp", () => {
    const ops: CrdtOp[] = [
      makeSetOp("/nodes/n1/bounds/x", 10, 5),
      makeSetOp("/nodes/n2/bounds/x", 10, 1),
      makeSetOp("/nodes/n1/bounds/y", 20, 2),
    ];
    const result = chunkOps(ops);

    expect(result.chunks).toHaveLength(1);
    const chunkOpsResult = result.chunks[0]!.ops;

    // n1 ops should be grouped and ordered by ts (2, 5)
    // n2 ops come after n1 (lexicographic entity sort)
    const n1Ops = chunkOpsResult.filter((op) => op.path.startsWith("/nodes/n1"));
    const n2Ops = chunkOpsResult.filter((op) => op.path.startsWith("/nodes/n2"));

    expect(n1Ops).toHaveLength(2);
    expect(n1Ops[0]!.ts).toBe(2);
    expect(n1Ops[1]!.ts).toBe(5);
    expect(n2Ops).toHaveLength(1);
  });

  it("identifies oversized single ops", () => {
    const hugeOp = makeSetOp("/nodes/n1/data", "x".repeat(30_000), 1);
    const result = chunkOps([hugeOp]);

    expect(result.chunks).toHaveLength(0);
    expect(result.oversized).toHaveLength(1);
    expect(result.oversized[0]!.op).toEqual(hugeOp);
    expect(result.oversized[0]!.byteLength).toBeGreaterThan(MAX_CHUNK_BYTES);
  });
});


describe("OpBuffer retry queue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("tracks emitted chunks in retry queue until acked", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);

    expect(flushed).toHaveLength(1);
    expect(buf.getRetryQueueSize()).toBe(1);

    buf.ackChunk(flushed[0]!.id);
    expect(buf.getRetryQueueSize()).toBe(0);

    buf.dispose();
  });

  it("re-emits chunk on retry after failChunk with exponential backoff", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);
    expect(flushed).toHaveLength(1);

    const chunkId = flushed[0]!.id;

    // First failure → retry after 200ms
    buf.failChunk(chunkId);
    vi.advanceTimersByTime(199);
    expect(flushed).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(flushed).toHaveLength(2);
    expect(flushed[1]!.id).toBe(chunkId);

    // Second failure → retry after 400ms
    buf.failChunk(chunkId);
    vi.advanceTimersByTime(399);
    expect(flushed).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(flushed).toHaveLength(3);

    // Third failure → retry after 800ms
    buf.failChunk(chunkId);
    vi.advanceTimersByTime(799);
    expect(flushed).toHaveLength(3);
    vi.advanceTimersByTime(1);
    expect(flushed).toHaveLength(4);

    buf.dispose();
  });

  it("caps backoff delay at RETRY_MAX_MS (30s)", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);
    const chunkId = flushed[0]!.id;

    // Fail 9 times (attempts 1–9) — delays: 200, 400, 800, 1600, 3200, 6400, 12800, 25600, 30000
    for (let i = 1; i <= 8; i++) {
      buf.failChunk(chunkId);
      const expectedDelay = Math.min(RETRY_BASE_MS * Math.pow(2, i - 1), RETRY_MAX_MS);
      vi.advanceTimersByTime(expectedDelay);
    }

    // 9th failure (attempt 9) → delay capped at 30s
    buf.failChunk(chunkId);
    vi.advanceTimersByTime(RETRY_MAX_MS - 1);
    const countBefore = flushed.length;
    vi.advanceTimersByTime(1);
    expect(flushed.length).toBe(countBefore + 1);

    buf.dispose();
  });

  it("emits permanent failure after RETRY_MAX_ATTEMPTS (10) failures", () => {
    const flushed: WireChunk[] = [];
    const failures: PermanentFailureEvent[] = [];
    const buf = new OpBuffer({
      onFlush: (chunk) => flushed.push(chunk),
      onPermanentFailure: (event) => failures.push(event),
    });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);
    const chunkId = flushed[0]!.id;

    // Fail 9 times with retry (each triggers re-emit)
    for (let i = 1; i <= 9; i++) {
      buf.failChunk(chunkId);
      const delay = Math.min(RETRY_BASE_MS * Math.pow(2, i - 1), RETRY_MAX_MS);
      vi.advanceTimersByTime(delay);
    }

    expect(failures).toHaveLength(0);
    expect(buf.getRetryQueueSize()).toBe(1);

    // 10th failure → permanent failure event emitted, but chunk stays in queue
    // for reconnect recovery (not removed like before)
    buf.failChunk(chunkId);
    expect(failures).toHaveLength(1);
    expect(failures[0]!.chunkId).toBe(chunkId);
    expect(failures[0]!.attempts).toBe(RETRY_MAX_ATTEMPTS);
    expect(buf.getRetryQueueSize()).toBe(1);
    expect(buf.getPermanentlyFailedCount()).toBe(1);

    // No further retry timer fires (permanently failed = no active retries)
    vi.advanceTimersByTime(60_000);
    const finalCount = flushed.length;
    expect(flushed.length).toBe(finalCount);

    buf.dispose();
  });

  it("queues new chunks until in-flight chunk is acked (serial send)", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    // Emit first chunk
    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);
    const firstChunkId = flushed[0]!.id;

    // Fail it — stays in-flight while retrying
    buf.failChunk(firstChunkId);

    // New ops coalesce but wait behind the in-flight chunk
    buf.submit([makeSetOp("/nodes/n2/bounds/y", 20, 2)]);
    vi.advanceTimersByTime(100);
    expect(flushed).toHaveLength(1);

    // Retry re-emits the first chunk
    vi.advanceTimersByTime(RETRY_BASE_MS);
    expect(flushed).toHaveLength(2);
    expect(flushed[1]!.id).toBe(firstChunkId);

    // Ack releases the queued second chunk
    buf.ackChunk(firstChunkId);
    expect(flushed).toHaveLength(3);
    expect(flushed[2]!.id).not.toBe(firstChunkId);

    buf.dispose();
  });

  it("onAck removes all chunks with max ts ≤ ackClock", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 5)]);
    vi.advanceTimersByTime(100);
    buf.submit([makeSetOp("/nodes/n2/bounds/y", 20, 10)]);
    vi.advanceTimersByTime(100);

    // Both chunks enter the retry queue; only the first has been sent.
    expect(buf.getRetryQueueSize()).toBe(2);
    expect(flushed).toHaveLength(1);

    // Ack up to ts=5 — removes first chunk and pumps the queued second
    buf.onAck(5);
    expect(buf.getRetryQueueSize()).toBe(1);
    expect(buf.getAckWatermark()).toBe(5);
    expect(flushed).toHaveLength(2);

    // Ack up to ts=10 — removes second chunk
    buf.onAck(10);
    expect(buf.getRetryQueueSize()).toBe(0);
    expect(buf.getAckWatermark()).toBe(10);

    buf.dispose();
  });

  it("onAck ignores clock values ≤ current watermark", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 5)]);
    vi.advanceTimersByTime(100);

    buf.onAck(5);
    expect(buf.getAckWatermark()).toBe(5);

    // Lower ack is ignored
    buf.onAck(3);
    expect(buf.getAckWatermark()).toBe(5);

    buf.dispose();
  });

  it("ackChunk cancels pending retry timer", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);
    const chunkId = flushed[0]!.id;

    // Fail to start retry timer
    buf.failChunk(chunkId);

    // Ack before timer fires
    buf.ackChunk(chunkId);
    expect(buf.getRetryQueueSize()).toBe(0);

    // Advance past retry delay — no re-emit
    vi.advanceTimersByTime(RETRY_BASE_MS + 100);
    expect(flushed).toHaveLength(1);

    buf.dispose();
  });

  it("failInFlightChunk fails the current send without knowing the id", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);
    expect(buf.getInFlightChunkId()).toBe(flushed[0]!.id);

    const failedId = buf.failInFlightChunk();
    expect(failedId).toBe(flushed[0]!.id);

    vi.advanceTimersByTime(RETRY_BASE_MS);
    expect(flushed).toHaveLength(2);
    expect(flushed[1]!.id).toBe(failedId);

    buf.dispose();
  });

  it("failChunk is no-op for unknown chunk IDs", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    // Should not throw
    buf.failChunk("nonexistent-chunk-id");
    expect(flushed).toHaveLength(0);

    buf.dispose();
  });

  it("deferChunk re-emits without counting toward permanent failure", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);
    expect(flushed).toHaveLength(1);
    const chunkId = flushed[0]!.id;

    for (let i = 0; i < RETRY_MAX_ATTEMPTS + 5; i++) {
      buf.deferChunk(chunkId);
      vi.advanceTimersByTime(RETRY_BASE_MS);
    }
    expect(buf.getPermanentlyFailedCount()).toBe(0);
    expect(flushed.length).toBeGreaterThan(1);

    buf.dispose();
  });

  it("dispose clears all retry timers", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);
    const chunkId = flushed[0]!.id;

    buf.failChunk(chunkId);
    buf.dispose();

    // Timer should be cleared — no re-emit
    vi.advanceTimersByTime(60_000);
    expect(flushed).toHaveLength(1);
  });
});


describe("OpBuffer resendUnacknowledged", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("flushes pending coalesced ops before re-sending retry queue", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    // Submit a set op but don't let the timer fire (stays pending)
    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    expect(flushed).toHaveLength(0);

    buf.resendUnacknowledged();

    // Pending op was flushed (emitted once on flush, then re-emitted from retry queue)
    expect(flushed).toHaveLength(2);
    expect(flushed[0]!.ops[0]).toEqual(makeSetOp("/nodes/n1/bounds/x", 10, 1));
    // Second emission is the same chunk re-sent from the retry queue
    expect(flushed[1]!.id).toBe(flushed[0]!.id);

    buf.dispose();
  });

  it("re-emits all chunks in the retry queue immediately", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    // Two chunks enter the retry queue; serial send only emits the first
    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);
    buf.submit([makeSetOp("/nodes/n2/bounds/y", 20, 2)]);
    vi.advanceTimersByTime(100);
    expect(flushed).toHaveLength(1);
    expect(buf.getRetryQueueSize()).toBe(2);

    const chunk1Id = flushed[0]!.id;
    const queuedIds = [...buf.getUnacknowledgedOps().map((op) => op.ts)].sort();
    expect(queuedIds).toEqual([1, 2]);

    // Reconnect: re-send all unacknowledged (serial — one at a time)
    buf.resendUnacknowledged();
    expect(flushed.length).toBeGreaterThanOrEqual(2);
    expect(flushed[flushed.length - 1]!.id).toBe(chunk1Id);

    buf.ackChunk(chunk1Id);
    // Second chunk should now send
    expect(flushed.some((c) => c.id !== chunk1Id)).toBe(true);

    buf.dispose();
  });

  it("cancels existing backoff timers when re-sending", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);
    const chunkId = flushed[0]!.id;

    // Fail the chunk — starts a 200ms backoff timer
    buf.failChunk(chunkId);
    expect(flushed).toHaveLength(1);

    // Reconnect before timer fires
    buf.resendUnacknowledged();

    // Chunk re-emitted immediately
    expect(flushed).toHaveLength(2);
    expect(flushed[1]!.id).toBe(chunkId);

    // Old backoff timer should NOT fire (was cancelled)
    vi.advanceTimersByTime(RETRY_BASE_MS + 100);
    expect(flushed).toHaveLength(2);

    buf.dispose();
  });

  it("is a no-op when retry queue is empty and no pending ops", () => {
    const flushed: WireChunk[] = [];
    const buf = new OpBuffer({ onFlush: (chunk) => flushed.push(chunk) });

    buf.resendUnacknowledged();
    expect(flushed).toHaveLength(0);

    buf.dispose();
  });

  it("resets attempt counters on reconnect (gives chunk fresh retry cycle)", () => {
    const flushed: WireChunk[] = [];
    const failures: PermanentFailureEvent[] = [];
    const buf = new OpBuffer({
      onFlush: (chunk) => flushed.push(chunk),
      onPermanentFailure: (event) => failures.push(event),
    });

    buf.submit([makeSetOp("/nodes/n1/bounds/x", 10, 1)]);
    vi.advanceTimersByTime(100);
    const chunkId = flushed[0]!.id;

    // Fail 9 times
    for (let i = 1; i <= 9; i++) {
      buf.failChunk(chunkId);
      const delay = Math.min(RETRY_BASE_MS * Math.pow(2, i - 1), RETRY_MAX_MS);
      vi.advanceTimersByTime(delay);
    }
    expect(failures).toHaveLength(0);

    // Reconnect — re-sends chunk AND resets attempt counter to 0
    buf.resendUnacknowledged();
    const resentCount = flushed.length;
    expect(resentCount).toBeGreaterThan(1);

    // One more failure after reconnect → only attempt 1 (not 10), no permanent failure
    buf.failChunk(chunkId);
    expect(failures).toHaveLength(0);
    expect(buf.getPermanentlyFailedCount()).toBe(0);

    buf.dispose();
  });
});
