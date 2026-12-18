import { describe, expect, it } from "vitest";

import type { InsertOp } from "./crdtOps";
import { MAX_CHUNK_BYTES, OpBuffer } from "./opBuffer";
import {
  MAX_CHUNK_STRING_BYTES,
  reassembleSrcChunks,
  splitOversizedOp,
  splitUtf8String,
} from "./splitOversizedOp";

describe("splitUtf8String", () => {
  it("returns a single chunk when under the limit", () => {
    expect(splitUtf8String("hello", 100)).toEqual(["hello"]);
  });

  it("splits a long ASCII string into ≤ maxBytes pieces", () => {
    const text = "a".repeat(50_000);
    const chunks = splitUtf8String(text, MAX_CHUNK_STRING_BYTES);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("")).toBe(text);
    for (const chunk of chunks) {
      expect(new TextEncoder().encode(chunk).byteLength).toBeLessThanOrEqual(MAX_CHUNK_STRING_BYTES);
    }
  });
});

describe("reassembleSrcChunks", () => {
  it("returns null without chunk metadata", () => {
    expect(reassembleSrcChunks({ src: "data:..." })).toBeNull();
  });

  it("concatenates srcChunkN fields", () => {
    expect(
      reassembleSrcChunks({
        srcChunkCount: 3,
        srcChunk0: "aa",
        srcChunk1: "bb",
        srcChunk2: "cc",
      }),
    ).toBe("aabbcc");
  });
});

describe("splitOversizedOp", () => {
  it("returns null for small ops", () => {
    const op: InsertOp = {
      op: "insert",
      path: "/nodes",
      id: "n1",
      value: { id: "n1", type: "image", data: { src: "data:tiny" } },
      ts: 1,
      peer: "p",
    };
    expect(splitOversizedOp(op)).toBeNull();
  });

  it("splits an oversized image insert into stripped insert + chunk sets", () => {
    const src = `data:image/png;base64,${"A".repeat(40_000)}`;
    const op: InsertOp = {
      op: "insert",
      path: "/nodes",
      id: "img-1",
      value: {
        id: "img-1",
        type: "image",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        data: { src, naturalWidth: 100, naturalHeight: 80 },
      },
      ts: 5,
      peer: "peer-a",
    };
    expect(JSON.stringify(op).length).toBeGreaterThan(MAX_CHUNK_BYTES);

    const split = splitOversizedOp(op);
    expect(split).not.toBeNull();
    expect(split!.length).toBeGreaterThan(1);

    const insert = split![0] as InsertOp;
    expect(insert.op).toBe("insert");
    const data = (insert.value as { data: Record<string, unknown> }).data;
    expect(data.src).toBeUndefined();
    expect(data.srcChunkCount).toBeGreaterThan(1);
    expect(data.naturalWidth).toBe(100);

    const chunkOps = split!.slice(1);
    for (const chunkOp of chunkOps) {
      expect(JSON.stringify(chunkOp).length).toBeLessThan(MAX_CHUNK_BYTES);
      expect(chunkOp.op).toBe("set");
    }

    const reassembled: Record<string, unknown> = { ...data };
    for (const chunkOp of chunkOps) {
      if (chunkOp.op !== "set") continue;
      const key = chunkOp.path.split("/").pop()!;
      reassembled[key] = chunkOp.value;
    }
    expect(reassembleSrcChunks(reassembled)).toBe(src);
  });

  it("does not produce srcChunk* for Asset_Reference src (even when oversized)", () => {
    const assetSrc = `drwr-asset://${"a".repeat(40_000)}`;
    const op: InsertOp = {
      op: "insert",
      path: "/nodes",
      id: "img-asset",
      value: {
        id: "img-asset",
        type: "image",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        data: {
          src: assetSrc,
          contentHash: "abc",
          mime: "image/png",
          naturalWidth: 100,
          naturalHeight: 80,
        },
      },
      ts: 5,
      peer: "peer-a",
    };
    expect(JSON.stringify(op).length).toBeGreaterThan(MAX_CHUNK_BYTES);
    // Thin refs must not be rewritten into srcChunk fields.
    expect(splitOversizedOp(op)).toBeNull();
  });
});

describe("OpBuffer oversized image split", () => {
  it("emits multiple wire chunks instead of dropping a large image insert", async () => {
    const flushed: import("./crdtOps").CrdtOp[][] = [];
    const oversized: import("./crdtOps").CrdtOp[] = [];
    const chunkIds: string[] = [];
    const buf = new OpBuffer({
      onFlush: (chunk) => {
        flushed.push([...chunk.ops]);
        chunkIds.push(chunk.id);
      },
      onOversizedOp: (op) => oversized.push(op),
      coalesceMs: 1,
    });

    const src = `data:image/png;base64,${"B".repeat(40_000)}`;
    buf.submit([
      {
        op: "insert",
        path: "/nodes",
        id: "img-big",
        value: {
          id: "img-big",
          type: "image",
          data: { src, naturalWidth: 10, naturalHeight: 10 },
        },
        ts: 1,
        peer: "p",
      },
    ]);

    await new Promise((r) => setTimeout(r, 5));
    buf.flush();

    // Drain ack-gated send queue
    let safety = 0;
    while (buf.getRetryQueueSize() > flushed.length && safety < 20) {
      // retry queue includes in-flight + queued; ack advances
      buf.ackChunk(chunkIds[chunkIds.length - 1]!);
      safety += 1;
    }
    // Ack remaining in-flight
    while (chunkIds.length > 0 && buf.getRetryQueueSize() > 0 && safety < 40) {
      buf.ackChunk(chunkIds[Math.min(chunkIds.length, flushed.length) - 1]!);
      // ack the latest flushed
      if (flushed.length > 0) {
        buf.ackChunk(chunkIds[flushed.length - 1]!);
      }
      safety += 1;
    }

    expect(oversized).toHaveLength(0);
    const allOps = flushed.flat();
    expect(allOps.length).toBeGreaterThan(1);
    expect(allOps.some((o) => o.op === "insert")).toBe(true);
    expect(allOps.some((o) => o.op === "set")).toBe(true);

    buf.dispose();
  });

  it("holds later image chunks until the prior Wire_Chunk is acked", async () => {
    const flushed: string[] = [];
    const buf = new OpBuffer({
      onFlush: (chunk) => flushed.push(chunk.id),
      coalesceMs: 1,
    });

    const src = `data:image/png;base64,${"C".repeat(40_000)}`;
    buf.submit([
      {
        op: "insert",
        path: "/nodes",
        id: "img-serial",
        value: {
          id: "img-serial",
          type: "image",
          data: { src, naturalWidth: 10, naturalHeight: 10 },
        },
        ts: 1,
        peer: "p",
      },
    ]);
    await new Promise((r) => setTimeout(r, 5));
    buf.flush();

    expect(flushed.length).toBe(1);
    const firstId = flushed[0]!;
    buf.ackChunk(firstId);
    expect(flushed.length).toBeGreaterThan(1);

    buf.dispose();
  });
});
