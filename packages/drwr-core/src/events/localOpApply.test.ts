import { describe, expect, it, vi } from "vitest";

import type { DiagramDocument } from "../types";
import type { CrdtOp, OpApplyResult, SetOp } from "./crdtOps";
import { applyLocalOps } from "./localOpApply";
import type { WasmDocEngine } from "./wasmDocEngine";
import type { IDocumentStore } from "../store/DocumentStore";

function makeSetOp(path: string, value: unknown, ts: number): SetOp {
  return { op: "set", path, value, ts, peer: "peer-a" };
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

describe("applyLocalOps", () => {
  it("returns success without calling engine when ops array is empty", () => {
    const engine = createMockEngine();
    const store = createMockStore();

    const result = applyLocalOps([], engine, store);

    expect(result).toEqual({ success: true });
    expect(engine.applyOps).not.toHaveBeenCalled();
    expect(engine.exportDocument).not.toHaveBeenCalled();
    expect(store.replaceDocument).not.toHaveBeenCalled();
  });

  it("applies ops, exports document, and writes to store on success", () => {
    const engine = createMockEngine({ success: true });
    const store = createMockStore();
    const ops: CrdtOp[] = [makeSetOp("/nodes/n1/bounds/x", 42, 1)];

    const result = applyLocalOps(ops, engine, store);

    expect(result.success).toBe(true);
    expect(engine.applyOps).toHaveBeenCalledWith(ops);
    expect(engine.exportDocument).toHaveBeenCalled();
    expect(store.replaceDocument).toHaveBeenCalledWith(EMPTY_DOC);
  });

  it("still exports and writes to store on partial failure", () => {
    const errors = [{ index: 1, message: "path not found" }];
    const engine = createMockEngine({ success: false, errors });
    const store = createMockStore();
    const ops: CrdtOp[] = [
      makeSetOp("/nodes/n1/bounds/x", 10, 1),
      makeSetOp("/invalid/path", 99, 2),
    ];

    const result = applyLocalOps(ops, engine, store);

    expect(result.success).toBe(false);
    expect(result.errors).toEqual(errors);
    // Valid ops were applied — doc is still exported and stored
    expect(engine.exportDocument).toHaveBeenCalled();
    expect(store.replaceDocument).toHaveBeenCalledWith(EMPTY_DOC);
  });

  it("passes the exported document (not a stale copy) to the store", () => {
    const updatedDoc = { ...EMPTY_DOC, nodes: [{ id: "n1" }] } as unknown as DiagramDocument;
    const engine = createMockEngine();
    (engine.exportDocument as ReturnType<typeof vi.fn>).mockReturnValue(updatedDoc);
    const store = createMockStore();

    applyLocalOps([makeSetOp("/nodes/n1/bounds/x", 5, 1)], engine, store);

    expect(store.replaceDocument).toHaveBeenCalledWith(updatedDoc);
  });
});
