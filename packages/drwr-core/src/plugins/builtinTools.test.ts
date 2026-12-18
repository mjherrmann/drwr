import { describe, expect, it, vi } from "vitest";

import { DiagramEngine } from "../engine/DiagramEngine";
import { createNodeRecord } from "../store";
import { asConnectorId, asGroupId, asNodeId } from "../types";
import { isAdditiveModifier, selectTool } from "./builtinTools";
import type { ToolContext } from "./types";

function mockContext(engine: DiagramEngine, hit: ToolContext["hitTest"] extends (w: infer _W) => infer R ? R : never): ToolContext {
  return {
    engine,
    screenToWorld: (screen) => screen,
    worldToScreen: (world) => world,
    hitTest: () => hit,
    hitTestRect: () => ({ nodeIds: [], connectorIds: [], groupIds: [] }),
    pointerScreenPoint: () => ({ x: 0, y: 0 }),
    viewportBounds: () => ({ x: 0, y: 0, width: 1000, height: 800 }),
  };
}

describe("isAdditiveModifier", () => {
  it("detects metaKey and ctrlKey", () => {
    expect(isAdditiveModifier({ metaKey: true, ctrlKey: false } as PointerEvent)).toBe(true);
    expect(isAdditiveModifier({ metaKey: false, ctrlKey: true } as PointerEvent)).toBe(true);
    expect(isAdditiveModifier({ metaKey: false, ctrlKey: false } as PointerEvent)).toBe(false);
  });

  it("treats sticky multi-select as additive without Cmd/Ctrl", () => {
    const engine = new DiagramEngine();
    expect(
      isAdditiveModifier({ metaKey: false, ctrlKey: false } as PointerEvent, engine),
    ).toBe(false);
    engine.setStickyMultiSelect(true);
    expect(
      isAdditiveModifier({ metaKey: false, ctrlKey: false } as PointerEvent, engine),
    ).toBe(true);
  });
});

describe("selectTool", () => {
  it("replaces selection on plain node click", () => {
    const engine = new DiagramEngine();
    const nodeId = asNodeId("n1");
    engine.documentStore.addNode(
      createNodeRecord({ id: nodeId, type: "square", bounds: { x: 0, y: 0, width: 40, height: 40 } }),
    );
    engine.setSelection({ nodeIds: [asNodeId("other")], connectorIds: [], groupIds: [] });

    selectTool.onPointerDown?.(
      { button: 0, metaKey: false, ctrlKey: false } as PointerEvent,
      mockContext(engine, { kind: "node", nodeId }),
    );

    expect(engine.getSelection()).toEqual({ nodeIds: [nodeId], connectorIds: [], groupIds: [] });
  });

  it("toggles membership with additive modifier", () => {
    const engine = new DiagramEngine();
    const nodeA = asNodeId("a");
    const nodeB = asNodeId("b");
    engine.setSelection({ nodeIds: [nodeA], connectorIds: [], groupIds: [] });

    selectTool.onPointerDown?.(
      { button: 0, metaKey: true, ctrlKey: false } as PointerEvent,
      mockContext(engine, { kind: "node", nodeId: nodeB }),
    );
    expect(engine.getSelection().nodeIds).toEqual([nodeA, nodeB]);

    selectTool.onPointerDown?.(
      { button: 0, metaKey: true, ctrlKey: false } as PointerEvent,
      mockContext(engine, { kind: "node", nodeId: nodeA }),
    );
    expect(engine.getSelection().nodeIds).toEqual([nodeB]);
  });

  it("Cmd/Ctrl+click toggles connectors in and out of selection", () => {
    const engine = new DiagramEngine();
    const c1 = asConnectorId("c1");
    const c2 = asConnectorId("c2");
    engine.setSelection({ nodeIds: [], connectorIds: [c1], groupIds: [] });

    selectTool.onPointerDown?.(
      { button: 0, metaKey: false, ctrlKey: true } as PointerEvent,
      mockContext(engine, { kind: "connector", connectorId: c2 }),
    );
    expect(engine.getSelection().connectorIds).toEqual([c1, c2]);

    selectTool.onPointerDown?.(
      { button: 0, metaKey: false, ctrlKey: true } as PointerEvent,
      mockContext(engine, { kind: "connector", connectorId: c1 }),
    );
    expect(engine.getSelection().connectorIds).toEqual([c2]);
  });

  it("sticky multi-select: additive without Cmd/Ctrl; off replaces; Cmd/Ctrl still works when off", () => {
    const engine = new DiagramEngine();
    const nodeA = asNodeId("a");
    const nodeB = asNodeId("b");
    const nodeC = asNodeId("c");
    for (const id of [nodeA, nodeB, nodeC]) {
      engine.documentStore.addNode(
        createNodeRecord({
          id,
          type: "square",
          bounds: { x: 0, y: 0, width: 40, height: 40 },
        }),
      );
    }
    engine.setSelection({ nodeIds: [nodeA], connectorIds: [], groupIds: [] });

    engine.setStickyMultiSelect(true);
    selectTool.onPointerDown?.(
      { button: 0, metaKey: false, ctrlKey: false } as PointerEvent,
      mockContext(engine, { kind: "node", nodeId: nodeB }),
    );
    expect(engine.getSelection().nodeIds).toEqual([nodeA, nodeB]);

    engine.setStickyMultiSelect(false);
    selectTool.onPointerDown?.(
      { button: 0, metaKey: false, ctrlKey: false } as PointerEvent,
      mockContext(engine, { kind: "node", nodeId: nodeC }),
    );
    expect(engine.getSelection()).toEqual({ nodeIds: [nodeC], connectorIds: [], groupIds: [] });

    selectTool.onPointerDown?.(
      { button: 0, metaKey: true, ctrlKey: false } as PointerEvent,
      mockContext(engine, { kind: "node", nodeId: nodeA }),
    );
    expect(engine.getSelection().nodeIds).toEqual([nodeC, nodeA]);
  });

  it("defers empty-click clear until pointer up", () => {
    const engine = new DiagramEngine();
    engine.setSelection({ nodeIds: [asNodeId("keep")], connectorIds: [], groupIds: [] });
    const ctx = mockContext(engine, null);

    selectTool.onPointerDown?.(
      { button: 0, metaKey: false, ctrlKey: false } as PointerEvent,
      ctx,
    );
    expect(engine.getSelection().nodeIds).toEqual([asNodeId("keep")]);

    selectTool.onPointerUp?.({ button: 0 } as PointerEvent, ctx);
    expect(engine.getSelection()).toEqual({ nodeIds: [], connectorIds: [], groupIds: [] });
  });

  it("does not clear on empty click when additive modifier is held", () => {
    const engine = new DiagramEngine();
    const keep = asNodeId("keep");
    engine.setSelection({ nodeIds: [keep], connectorIds: [], groupIds: [] });
    const ctx = mockContext(engine, null);

    selectTool.onPointerDown?.(
      { button: 0, metaKey: true, ctrlKey: false } as PointerEvent,
      ctx,
    );
    selectTool.onPointerUp?.({ button: 0 } as PointerEvent, ctx);
    expect(engine.getSelection().nodeIds).toEqual([keep]);
  });

  it("preserves selection on port hit without calling setSelection", () => {
    const engine = new DiagramEngine();
    const nodeId = asNodeId("n1");
    engine.documentStore.addNode(
      createNodeRecord({ id: nodeId, type: "square", bounds: { x: 0, y: 0, width: 40, height: 40 } }),
    );
    engine.setSelection({ nodeIds: [nodeId], connectorIds: [], groupIds: [] });
    const setSelection = vi.spyOn(engine, "setSelection");

    const ctx: ToolContext = {
      engine,
      screenToWorld: (screen) => screen,
      worldToScreen: (world) => world,
      hitTest: () => ({ kind: "node", nodeId }),
      hitTestRect: () => ({ nodeIds: [], connectorIds: [], groupIds: [] }),
      pointerScreenPoint: () => ({ x: 20, y: 20 }),
      viewportBounds: () => ({ x: 0, y: 0, width: 1000, height: 800 }),
    };

    vi.spyOn(engine.pluginHost.nodeRegistry, "getPorts").mockReturnValue([
      { id: "p1", local: { x: 20, y: 20 } },
    ]);

    selectTool.onPointerDown?.(
      { button: 0, metaKey: false, ctrlKey: false } as PointerEvent,
      ctx,
    );

    expect(setSelection).not.toHaveBeenCalled();
  });

  it("promotes plain click on a grouped member to outermost groupIds", () => {
    const engine = new DiagramEngine();
    const n1 = asNodeId("n1");
    const n2 = asNodeId("n2");
    const n3 = asNodeId("n3");
    for (const [id, x] of [
      [n1, 0],
      [n2, 60],
      [n3, 120],
    ] as const) {
      engine.documentStore.addNode(
        createNodeRecord({
          id,
          type: "square",
          bounds: { x, y: 0, width: 40, height: 40 },
        }),
      );
    }
    engine.documentStore.addGroup({
      id: asGroupId("g-inner"),
      memberRefs: [
        { kind: "node", id: n1 },
        { kind: "node", id: n2 },
      ],
    });
    engine.documentStore.addGroup({
      id: asGroupId("g-outer"),
      memberRefs: [
        { kind: "group", id: asGroupId("g-inner") },
        { kind: "node", id: n3 },
      ],
    });

    selectTool.onPointerDown?.(
      { button: 0, metaKey: false, ctrlKey: false } as PointerEvent,
      mockContext(engine, { kind: "node", nodeId: n1 }),
    );

    expect(engine.getSelection()).toEqual({
      nodeIds: [],
      connectorIds: [],
      groupIds: [asGroupId("g-outer")],
    });
  });

  it("additive click toggles group unit without selecting the leaf", () => {
    const engine = new DiagramEngine();
    const n1 = asNodeId("n1");
    const n2 = asNodeId("n2");
    for (const [id, x] of [
      [n1, 0],
      [n2, 60],
    ] as const) {
      engine.documentStore.addNode(
        createNodeRecord({
          id,
          type: "square",
          bounds: { x, y: 0, width: 40, height: 40 },
        }),
      );
    }
    engine.documentStore.addGroup({
      id: asGroupId("g1"),
      memberRefs: [
        { kind: "node", id: n1 },
        { kind: "node", id: n2 },
      ],
    });
    engine.setSelection({ nodeIds: [asNodeId("other")], connectorIds: [], groupIds: [] });

    selectTool.onPointerDown?.(
      { button: 0, metaKey: true, ctrlKey: false } as PointerEvent,
      mockContext(engine, { kind: "node", nodeId: n1 }),
    );

    expect(engine.getSelection()).toEqual({
      nodeIds: [asNodeId("other")],
      connectorIds: [],
      groupIds: [asGroupId("g1")],
    });
  });
});
