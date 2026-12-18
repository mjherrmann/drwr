import { describe, expect, it, vi } from "vitest";

import type { DiagramDocument } from "../types";
import type { IDocumentStore } from "../store/DocumentStore";
import type { CrdtOp, OpApplyResult, SetOp } from "./crdtOps";
import { applyRemoteOps, handleOpsNotify } from "./remoteOpApply";
import type { WasmDocEngine } from "./wasmDocEngine";

function makeSetOp(path: string, value: unknown, ts: number, peer = "peer-b"): SetOp {
  return { op: "set", path, value, ts, peer };
}

const EMPTY_DOC: DiagramDocument = {
  nodes: [],
  connectors: [],
  groups: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  grid: { size: 20, visible: false, snapToGrid: false },
  defaults: {},
  customColors: [],
} as unknown as DiagramDocument;

function createMockEngine(result: OpApplyResult = { success: true }): WasmDocEngine {
  return {
    loadDocument: vi.fn(),
    applyOps: vi.fn().mockReturnValue(result),
    setPeerId: vi.fn(),
    getClock: vi.fn().mockReturnValue(0),
    setClock: vi.fn(),
    gcTombstones: vi.fn(),
    exportDocument: vi.fn().mockReturnValue(EMPTY_DOC),
    destroy: vi.fn(),
  };
}

function createMockStore(): IDocumentStore {
  return {
    getDocument: vi.fn().mockReturnValue(EMPTY_DOC),
    replaceDocument: vi.fn(),
    addNode: vi.fn(),
    removeNode: vi.fn(),
    updateNode: vi.fn(),
    updateNodes: vi.fn(),
    addConnector: vi.fn(),
    removeConnector: vi.fn(),
    updateConnector: vi.fn(),
    getGroup: vi.fn(),
    addGroup: vi.fn(),
    removeGroup: vi.fn(),
    updateGroup: vi.fn(),
    pruneEmptyGroups: vi.fn(),
    updateViewport: vi.fn(),
    updateGrid: vi.fn(),
    updateDefaults: vi.fn(),
    updateCustomColors: vi.fn(),
    updateDocumentName: vi.fn(),
    updateDocumentMeta: vi.fn(),
    createNodeId: vi.fn(),
    createConnectorId: vi.fn(),
    createGroupId: vi.fn(),
  } as unknown as IDocumentStore;
}

describe("applyRemoteOps", () => {
  it("returns success without calling engine when ops array is empty", () => {
    const engine = createMockEngine();
    const store = createMockStore();

    const result = applyRemoteOps([], engine, store);

    expect(result).toEqual({ success: true });
    expect(engine.applyOps).not.toHaveBeenCalled();
    expect(engine.exportDocument).not.toHaveBeenCalled();
    expect(store.replaceDocument).not.toHaveBeenCalled();
  });

  it("applies ops via CRDT engine, exports, and writes to store", () => {
    const engine = createMockEngine({ success: true });
    const store = createMockStore();
    const ops: CrdtOp[] = [makeSetOp("/nodes/n1/bounds/x", 100, 5)];

    const result = applyRemoteOps(ops, engine, store);

    expect(result.success).toBe(true);
    expect(engine.applyOps).toHaveBeenCalledWith(ops);
    expect(engine.exportDocument).toHaveBeenCalled();
    expect(store.replaceDocument).toHaveBeenCalledWith(EMPTY_DOC);
  });

  it("still exports and writes to store on partial failure", () => {
    const errors = [{ index: 0, message: "stale op" }];
    const engine = createMockEngine({ success: false, errors });
    const store = createMockStore();
    const ops: CrdtOp[] = [makeSetOp("/nodes/n1/bounds/x", 10, 1)];

    const result = applyRemoteOps(ops, engine, store);

    expect(result.success).toBe(false);
    expect(result.errors).toEqual(errors);
    expect(engine.exportDocument).toHaveBeenCalled();
    expect(store.replaceDocument).toHaveBeenCalledWith(EMPTY_DOC);
  });

  it("passes the exported document (not stale) to the store", () => {
    const updatedDoc = { ...EMPTY_DOC, nodes: [{ id: "n1" }] } as unknown as DiagramDocument;
    const engine = createMockEngine();
    (engine.exportDocument as ReturnType<typeof vi.fn>).mockReturnValue(updatedDoc);
    const store = createMockStore();

    applyRemoteOps([makeSetOp("/nodes/n1/bounds/x", 42, 3)], engine, store);

    expect(store.replaceDocument).toHaveBeenCalledWith(updatedDoc);
  });

  it("applies multiple remote ops in a single batch", () => {
    const engine = createMockEngine({ success: true });
    const store = createMockStore();
    const ops: CrdtOp[] = [
      makeSetOp("/nodes/n1/bounds/x", 10, 2, "peer-b"),
      makeSetOp("/nodes/n1/bounds/y", 20, 3, "peer-c"),
    ];

    const result = applyRemoteOps(ops, engine, store);

    expect(result.success).toBe(true);
    expect(engine.applyOps).toHaveBeenCalledWith(ops);
  });
});

describe("handleOpsNotify", () => {
  it("parses a valid ops.notify message and applies ops", () => {
    const engine = createMockEngine({ success: true });
    const store = createMockStore();
    const ops: CrdtOp[] = [makeSetOp("/nodes/n1/bounds/x", 50, 7)];
    const json = JSON.stringify({
      jsonrpc: "2.0",
      method: "ops.notify",
      params: { ops },
    });

    const result = handleOpsNotify(json, engine, store);

    expect(result.success).toBe(true);
    expect(engine.applyOps).toHaveBeenCalledWith(ops);
    expect(store.replaceDocument).toHaveBeenCalledWith(EMPTY_DOC);
  });

  it("throws on invalid JSON", () => {
    const engine = createMockEngine();
    const store = createMockStore();

    expect(() => handleOpsNotify("not json", engine, store)).toThrow(
      /parseOpsNotify.*invalid JSON/,
    );
  });

  it("throws on non-ops.notify message", () => {
    const engine = createMockEngine();
    const store = createMockStore();
    const json = JSON.stringify({ jsonrpc: "2.0", method: "other.method", params: {} });

    expect(() => handleOpsNotify(json, engine, store)).toThrow(
      /parseOpsNotify.*not a valid ops.notify/,
    );
  });

  it("handles empty ops array in ops.notify gracefully", () => {
    const engine = createMockEngine();
    const store = createMockStore();
    const json = JSON.stringify({
      jsonrpc: "2.0",
      method: "ops.notify",
      params: { ops: [] },
    });

    const result = handleOpsNotify(json, engine, store);

    expect(result).toEqual({ success: true });
    expect(engine.applyOps).not.toHaveBeenCalled();
    expect(store.replaceDocument).not.toHaveBeenCalled();
  });
});
