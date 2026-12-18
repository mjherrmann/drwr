import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { createEmptyDocument } from "../store/factories";
import { createWasmDocEngineFromBytes } from "./wasmDocEngine";
import { splitOversizedOp } from "./splitOversizedOp";
import { chunkOps, MAX_CHUNK_BYTES } from "./opBuffer";
import type { CrdtOp } from "./crdtOps";

const wasmPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../doc-engine/dist/doc_engine.wasm",
);

function loadEngine() {
  const bytes = new Uint8Array(readFileSync(wasmPath));
  return createWasmDocEngineFromBytes(bytes);
}

function nodesList(doc: { nodes: unknown }): unknown[] {
  if (Array.isArray(doc.nodes)) return doc.nodes as unknown[];
  if (doc.nodes !== null && typeof doc.nodes === "object") {
    return Object.values(doc.nodes as Record<string, unknown>);
  }
  return [];
}

describe("image chunk ops via real WASM", () => {
  it("applies stripped insert + srcChunk sets in one batch", () => {
    const engine = loadEngine();
    engine.loadDocument(createEmptyDocument());

    const src = `data:image/png;base64,${"A".repeat(40_000)}`;
    const insertOp: CrdtOp = {
      op: "insert",
      path: "/nodes",
      id: "img-1",
      value: {
        id: "img-1",
        type: "image",
        bounds: { x: 0, y: 0, width: 100, height: 80 },
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        zIndex: 0,
        style: {
          fill: "#fff",
          stroke: "#000",
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
        label: { text: "" },
        data: { src, naturalWidth: 100, naturalHeight: 80 },
      },
      ts: 1,
      peer: "peer-a",
    };

    expect(JSON.stringify(insertOp).length).toBeGreaterThan(MAX_CHUNK_BYTES);
    const parts = splitOversizedOp(insertOp);
    expect(parts).not.toBeNull();
    expect(parts!.length).toBeGreaterThan(1);

    const result = engine.applyOps(parts!);
    expect(result.success).toBe(true);
    if (!result.success) {
      console.error(result.errors);
    }

    const doc = engine.exportDocument();
    const nodes = nodesList(doc);
    expect(nodes.length).toBe(1);
    const node = nodes[0] as { data?: Record<string, unknown> };
    expect(node.data?.srcChunkCount).toBeGreaterThan(1);
    expect(typeof node.data?.srcChunk0).toBe("string");

    engine.destroy();
  });

  it("applies multi-wire-chunk split in sequential batches (simulates OpBuffer)", () => {
    const engine = loadEngine();
    engine.loadDocument(createEmptyDocument());

    const src = `data:image/png;base64,${"B".repeat(40_000)}`;
    const insertOp: CrdtOp = {
      op: "insert",
      path: "/nodes",
      id: "img-2",
      value: {
        id: "img-2",
        type: "image",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
        data: { src, naturalWidth: 10, naturalHeight: 10 },
      },
      ts: 2,
      peer: "peer-b",
    };

    const parts = splitOversizedOp(insertOp)!;
    const { chunks, oversized } = chunkOps(parts);
    expect(oversized).toHaveLength(0);
    expect(chunks.length).toBeGreaterThan(1);

    for (const chunk of chunks) {
      const result = engine.applyOps(chunk.ops);
      expect(result.success, JSON.stringify(result)).toBe(true);
    }

    const doc = engine.exportDocument();
    const nodes = nodesList(doc);
    expect(nodes.length).toBe(1);

    engine.destroy();
  });
});
