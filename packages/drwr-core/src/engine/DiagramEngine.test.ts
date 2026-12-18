import { describe, expect, it, vi } from "vitest";

import { DiagramEngine } from "./DiagramEngine";
import { MoveNodeCommand, createMoveNodeCommand } from "../commands";
import type { EventBatch } from "../events";
import type { ReduceCommand } from "../history";
import { createNodeRecord } from "../store";
import { asNodeId, type DiagramDocument, type NodeId } from "../types";

function engineWithNode(): { engine: DiagramEngine; nodeId: NodeId } {
  const engine = new DiagramEngine();
  const nodeId = asNodeId("n1");
  engine.documentStore.addNode(
    createNodeRecord({ id: nodeId, type: "t", bounds: { x: 0, y: 0, width: 20, height: 20 } }),
  );
  return { engine, nodeId };
}

/** Minimal reduce-path stub: moves a node via a Sync EventBatch. */
function createMoveNodeReduceStub(
  nodeId: NodeId,
  newBounds: { x: number; y: number; width: number; height: number },
): ReduceCommand<"moveNode"> {
  return {
    kind: "moveNode",
    label: "Move node (reduce stub)",
    reduce(doc: DiagramDocument): EventBatch {
      const node = doc.nodes.find((n) => n.id === nodeId);
      if (node === undefined) {
        throw new Error(`reduce stub: missing node ${nodeId}`);
      }
      return {
        patches: [
          {
            type: "node:moved",
            bus: {
              nodeId,
              previousBounds: node.bounds,
              newBounds,
            },
          },
        ],
      };
    },
    apply(): void {
      throw new Error("reduce stub must not call apply");
    },
    revert(): void {
      throw new Error("reduce stub must not call revert");
    },
  };
}

describe("DiagramEngine command routing", () => {
  it("execute applies the command and records history", () => {
    const { engine, nodeId } = engineWithNode();
    engine.execute(createMoveNodeCommand(engine.documentStore, nodeId, { x: 10, y: 0, width: 20, height: 20 }));
    expect(engine.documentStore.getDocument().nodes[0]!.bounds.x).toBe(10);
    expect(engine.canUndo()).toBe(true);
  });

  it("skips a no-op command (no history entry, no event)", () => {
    const { engine, nodeId } = engineWithNode();
    const history = vi.fn();
    engine.eventBus.on("history:changed", history);
    engine.execute(createMoveNodeCommand(engine.documentStore, nodeId, { x: 0, y: 0, width: 20, height: 20 }));
    expect(engine.canUndo()).toBe(false);
    expect(history).not.toHaveBeenCalled();
  });

  it("undo/redo re-emit the store's document events", () => {
    const { engine, nodeId } = engineWithNode();
    const moved = vi.fn();
    engine.eventBus.on("node:moved", moved);
    engine.execute(createMoveNodeCommand(engine.documentStore, nodeId, { x: 10, y: 0, width: 20, height: 20 }));
    engine.undo();
    engine.redo();
    // one forward + one undo + one redo
    expect(moved).toHaveBeenCalledTimes(3);
  });

  it("clearHistory empties the stacks and emits history:changed", () => {
    const { engine, nodeId } = engineWithNode();
    engine.execute(createMoveNodeCommand(engine.documentStore, nodeId, { x: 10, y: 0, width: 20, height: 20 }));
    const history = vi.fn();
    engine.eventBus.on("history:changed", history);
    engine.clearHistory();
    expect(engine.canUndo()).toBe(false);
    expect(history).toHaveBeenCalledTimes(1);
  });
});

describe("DiagramEngine reduce-path execute", () => {
  it("execute commits via processor and records batch history", () => {
    const { engine, nodeId } = engineWithNode();
    const history = vi.fn();
    engine.eventBus.on("history:changed", history);

    engine.execute(
      createMoveNodeCommand(engine.documentStore, nodeId, { x: 15, y: 0, width: 20, height: 20 }),
    );

    expect(engine.documentStore.getDocument().nodes[0]!.bounds.x).toBe(15);
    expect(engine.canUndo()).toBe(true);
    expect(history).toHaveBeenCalledTimes(1);
  });

  it("rejects commands without reduce", () => {
    const { engine } = engineWithNode();
    const legacyOnly = {
      kind: "moveNode" as const,
      apply(): void {
        throw new Error("should not apply");
      },
      revert(): void {
        throw new Error("should not revert");
      },
    };
    expect(() => engine.execute(legacyOnly)).toThrow(/must implement reduce/);
  });

  it("reduce path commits via processor and undoes via inverse batch only", () => {
    const { engine, nodeId } = engineWithNode();
    const moved = vi.fn();
    const history = vi.fn();
    engine.eventBus.on("node:moved", moved);
    engine.eventBus.on("history:changed", history);

    const stub = createMoveNodeReduceStub(nodeId, { x: 40, y: 0, width: 20, height: 20 });
    engine.execute(stub);

    expect(engine.documentStore.getDocument().nodes[0]!.bounds.x).toBe(40);
    expect(engine.canUndo()).toBe(true);
    expect(moved).toHaveBeenCalledTimes(1);
    expect(history).toHaveBeenCalledTimes(1);

    // Undo/redo must use BatchHistoryCommand apply/revert (commitBatch), not stub.apply/revert.
    engine.undo();
    expect(engine.documentStore.getDocument().nodes[0]!.bounds.x).toBe(0);
    expect(moved).toHaveBeenCalledTimes(2);

    engine.redo();
    expect(engine.documentStore.getDocument().nodes[0]!.bounds.x).toBe(40);
    expect(moved).toHaveBeenCalledTimes(3);
  });

  it("reduce path skips no-op commands", () => {
    const { engine, nodeId } = engineWithNode();
    const history = vi.fn();
    engine.eventBus.on("history:changed", history);

    const stub: ReduceCommand<"moveNode"> = {
      ...createMoveNodeReduceStub(nodeId, { x: 1, y: 0, width: 20, height: 20 }),
      isNoOp: () => true,
    };
    engine.execute(stub);

    expect(engine.canUndo()).toBe(false);
    expect(history).not.toHaveBeenCalled();
    expect(engine.documentStore.getDocument().nodes[0]!.bounds.x).toBe(0);
  });
});

describe("DiagramEngine non-undoable state", () => {
  it("selection changes emit selection:changed but never touch history", () => {
    const { engine, nodeId } = engineWithNode();
    const selection = vi.fn();
    engine.eventBus.on("selection:changed", selection);
    engine.setSelection({ nodeIds: [nodeId], connectorIds: [], groupIds: [] });
    expect(selection).toHaveBeenCalledTimes(1);
    expect(engine.getSelection().nodeIds).toEqual([nodeId]);
    expect(engine.canUndo()).toBe(false);
  });

  it("render backend switching emits renderBackend:changed and does not touch history", () => {
    const engine = new DiagramEngine();
    const changed = vi.fn();
    engine.eventBus.on("renderBackend:changed", changed);
    expect(engine.getRenderBackendKind()).toBe("svg");
    engine.setRenderBackendKind("canvas2d");
    expect(engine.getRenderBackendKind()).toBe("canvas2d");
    expect(changed).toHaveBeenCalledWith({ kind: "canvas2d" });
    engine.setRenderBackendKind("canvas2d");
    expect(changed).toHaveBeenCalledTimes(1);
    expect(engine.canUndo()).toBe(false);
  });
});

describe("DiagramEngine placement preview and grid API", () => {
  it("setPlacementPreview stores state and emits placementPreview:changed", () => {
    const engine = new DiagramEngine();
    const changed = vi.fn();
    engine.eventBus.on("placementPreview:changed", changed);

    const preview = { rect: { x: 0, y: 0, width: 40, height: 30 }, snapped: true };
    engine.setPlacementPreview(preview);

    expect(engine.getPlacementPreview()).toEqual(preview);
    expect(changed).toHaveBeenCalledWith({ preview });
  });

  it("setPlacementPreview(null) clears state and emits", () => {
    const engine = new DiagramEngine();
    engine.setPlacementPreview({ rect: { x: 1, y: 2, width: 3, height: 4 }, snapped: false });
    const changed = vi.fn();
    engine.eventBus.on("placementPreview:changed", changed);

    engine.setPlacementPreview(null);

    expect(engine.getPlacementPreview()).toBeNull();
    expect(changed).toHaveBeenCalledWith({ preview: null });
  });

  it("setPlacementPreview skips emit when snap pose is unchanged", () => {
    const engine = new DiagramEngine();
    const preview = {
      rect: { x: 16, y: 32, width: 40, height: 30 },
      snapped: true,
      node: { type: "square" } as never,
    };
    engine.setPlacementPreview(preview);
    const changed = vi.fn();
    engine.eventBus.on("placementPreview:changed", changed);

    engine.setPlacementPreview({
      rect: { x: 16, y: 32, width: 40, height: 30 },
      snapped: true,
      node: { type: "square" } as never,
    });

    expect(changed).not.toHaveBeenCalled();
  });

  it("setPlacementPreview emits when the snapped origin moves", () => {
    const engine = new DiagramEngine();
    engine.setPlacementPreview({
      rect: { x: 16, y: 32, width: 40, height: 30 },
      snapped: true,
    });
    const changed = vi.fn();
    engine.eventBus.on("placementPreview:changed", changed);

    const next = { rect: { x: 32, y: 32, width: 40, height: 30 }, snapped: true };
    engine.setPlacementPreview(next);

    expect(changed).toHaveBeenCalledWith({ preview: next });
  });

  it("setGridSnapEnabled updates only snapEnabled and preserves gridUnitPx", () => {
    const engine = new DiagramEngine();
    const { gridUnitPx } = engine.documentStore.getDocument().grid;
    const changed = vi.fn();
    engine.eventBus.on("grid:changed", changed);

    engine.setGridSnapEnabled(false);

    const grid = engine.documentStore.getDocument().grid;
    expect(grid.snapEnabled).toBe(false);
    expect(grid.gridUnitPx).toBe(gridUnitPx);
    expect(changed).toHaveBeenCalledWith({ gridUnitPx, snapEnabled: false });
  });

  it("setGridSnapEnabled is a no-op when unchanged", () => {
    const engine = new DiagramEngine();
    const changed = vi.fn();
    engine.eventBus.on("grid:changed", changed);
    // Default snapEnabled is true; setting it to true again should not emit.
    engine.setGridSnapEnabled(true);
    expect(changed).not.toHaveBeenCalled();
  });

  it("updateGrid delegates to the document store and emits grid:changed", () => {
    const engine = new DiagramEngine();
    const changed = vi.fn();
    engine.eventBus.on("grid:changed", changed);

    engine.updateGrid({ gridUnitPx: 32, snapEnabled: false });

    expect(engine.documentStore.getDocument().grid).toEqual({ gridUnitPx: 32, snapEnabled: false });
    expect(changed).toHaveBeenCalledWith({ gridUnitPx: 32, snapEnabled: false });
  });

  it("getEffectiveGridUnit reflects viewport zoom via computeEffectiveGridUnit", () => {
    const engine = new DiagramEngine();
    const base = engine.documentStore.getDocument().grid.gridUnitPx;

    expect(engine.getEffectiveGridUnit()).toBe(base);

    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 0.1 });
    expect(engine.getEffectiveGridUnit()).toBe(128);

    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 3 });
    expect(engine.getEffectiveGridUnit()).toBe(8);
  });

  it("placement preview and grid changes never touch history", () => {
    const engine = new DiagramEngine();
    engine.setPlacementPreview({ rect: { x: 0, y: 0, width: 1, height: 1 }, snapped: true });
    engine.setGridSnapEnabled(false);
    engine.updateGrid({ gridUnitPx: 8, snapEnabled: true });
    expect(engine.canUndo()).toBe(false);
  });
});

describe("DiagramEngine snap guides lifecycle", () => {
  it("setSnapGuides stores guides and emits snapGuides:changed", () => {
    const engine = new DiagramEngine();
    const changed = vi.fn();
    engine.eventBus.on("snapGuides:changed", changed);

    const guides = [{ kind: "grid" as const, axis: "x" as const, position: 16 }];
    engine.setSnapGuides(guides);

    expect(engine.getSnapGuides()).toEqual(guides);
    expect(changed).toHaveBeenCalledWith({ guides });
  });

  it("setSnapGuides(null) clears guides and emits", () => {
    const engine = new DiagramEngine();
    engine.setSnapGuides([{ kind: "center", axis: "y", position: 40 }]);
    const changed = vi.fn();
    engine.eventBus.on("snapGuides:changed", changed);

    engine.setSnapGuides(null);

    expect(engine.getSnapGuides()).toBeNull();
    expect(changed).toHaveBeenCalledWith({ guides: null });
  });

  it("setSnapGuides skips emit when guides are unchanged", () => {
    const engine = new DiagramEngine();
    const guides = [
      { kind: "grid" as const, axis: "x" as const, position: 32 },
      { kind: "center" as const, axis: "y" as const, position: 48 },
    ];
    engine.setSnapGuides(guides);
    const changed = vi.fn();
    engine.eventBus.on("snapGuides:changed", changed);

    engine.setSnapGuides([
      { kind: "grid", axis: "x", position: 32 },
      { kind: "center", axis: "y", position: 48 },
    ]);

    expect(changed).not.toHaveBeenCalled();
  });

  it("setPlacementPreview(null) clears snap guides", () => {
    const engine = new DiagramEngine();
    engine.setSnapGuides([{ kind: "grid", axis: "x", position: 0 }]);
    const changed = vi.fn();
    engine.eventBus.on("snapGuides:changed", changed);

    engine.setPlacementPreview(null);

    expect(engine.getSnapGuides()).toBeNull();
    expect(changed).toHaveBeenCalledWith({ guides: null });
  });

  it("setGridSnapEnabled(false) clears snap guides", () => {
    const engine = new DiagramEngine();
    engine.setSnapGuides([{ kind: "center", axis: "x", position: 10 }]);
    const changed = vi.fn();
    engine.eventBus.on("snapGuides:changed", changed);

    engine.setGridSnapEnabled(false);

    expect(engine.getSnapGuides()).toBeNull();
    expect(changed).toHaveBeenCalledWith({ guides: null });
  });
});

describe("DiagramEngine connector authoring defaults", () => {
  it("returns initial defaults bezier / triangle", () => {
    const engine = new DiagramEngine();
    expect(engine.getConnectorAuthoringDefaults()).toEqual({
      routing: "bezier",
      arrowEnd: "triangle",
      arrowStart: "none",
    });
  });

  it("emits connectorDefaults:changed on update", () => {
    const engine = new DiagramEngine();
    const changed = vi.fn();
    engine.eventBus.on("connectorDefaults:changed", changed);

    engine.setConnectorAuthoringDefaults({ routing: "orthogonal", arrowEnd: "diamond" });

    expect(engine.getConnectorAuthoringDefaults()).toEqual({
      routing: "orthogonal",
      arrowEnd: "diamond",
      arrowStart: "none",
    });
    expect(changed).toHaveBeenCalledWith({
      defaults: { routing: "orthogonal", arrowEnd: "diamond", arrowStart: "none" },
    });
  });

  it("does not emit when patch is identical", () => {
    const engine = new DiagramEngine();
    const changed = vi.fn();
    engine.eventBus.on("connectorDefaults:changed", changed);

    engine.setConnectorAuthoringDefaults({ routing: "bezier" });
    expect(changed).not.toHaveBeenCalled();
  });

  it("tracks hovered node id", () => {
    const engine = new DiagramEngine();
    const nodeId = asNodeId("n1");
    engine.setHoveredNodeId(nodeId);
    expect(engine.getHoveredNodeId()).toBe(nodeId);
    engine.setHoveredNodeId(null);
    expect(engine.getHoveredNodeId()).toBeNull();
  });
});

describe("DiagramEngine gesture delegation", () => {
  it("coalesces a gesture into one history entry", () => {
    const { engine, nodeId } = engineWithNode();
    engine.beginGesture("moveNode", nodeId);
    for (let i = 1; i <= 4; i += 1) {
      engine.gestureSession.preview((s) =>
        s.updateNode(nodeId, { bounds: { x: i * 5, y: 0, width: 20, height: 20 } }),
      );
    }
    // The commit command records the pre-gesture bounds as its inverse, so a
    // whole drag collapses to a single history entry.
    engine.commitGesture(
      new MoveNodeCommand(
        nodeId,
        { x: 0, y: 0, width: 20, height: 20 },
        { x: 20, y: 0, width: 20, height: 20 },
      ),
    );
    expect(engine.commandHistory.pastCount).toBe(1);
  });

  it("cancel restores state with no history entry", () => {
    const { engine, nodeId } = engineWithNode();
    engine.beginGesture("moveNode", nodeId);
    engine.gestureSession.preview((s) =>
      s.updateNode(nodeId, { bounds: { x: 99, y: 0, width: 20, height: 20 } }),
    );
    engine.cancelGesture();
    expect(engine.documentStore.getDocument().nodes[0]!.bounds.x).toBe(0);
    expect(engine.canUndo()).toBe(false);
  });
});
