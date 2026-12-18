/**
 * Frame_Z_Band helpers — unit tests.
 */

import { describe, expect, it } from "vitest";

import { DefaultNodeRegistry } from "../plugins";
import type { NodeRendererTriad, NodeTypeDefinition } from "../plugins/types";
import { createEmptyDocument, createNodeRecord } from "../store";
import { asConnectorId, asNodeId, type ConnectorRecord } from "../types";

import { isFrameStackNode, nextFrameBandZIndex, planFrameBandInsert } from "./frameZBand";

const FULL_TRIAD: NodeRendererTriad = {
  svg: { drawLocal: () => {} },
  canvas2d: { drawLocal: () => {} },
  json: { serialize: () => ({}), deserialize: () => ({}) },
};

function registerFrameAndRect(registry: DefaultNodeRegistry): void {
  const frameDef: NodeTypeDefinition = {
    typeId: "frame",
    stackBand: "frame",
    createDefault: () =>
      createNodeRecord({
        id: asNodeId("frame-ph"),
        type: "frame",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
      }),
    getPorts: () => [],
    renderers: FULL_TRIAD,
  };
  const rectDef: NodeTypeDefinition = {
    typeId: "rectangle",
    createDefault: () =>
      createNodeRecord({
        id: asNodeId("rect-ph"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 10, height: 10 },
      }),
    getPorts: () => [],
    renderers: FULL_TRIAD,
  };
  registry.register(frameDef);
  registry.register(rectDef);
}

function connector(zIndex: number): ConnectorRecord {
  return {
    id: asConnectorId(`c-${zIndex}`),
    type: "straight",
    source: { kind: "port" as const, nodeId: asNodeId("a") },
    target: { kind: "port" as const, nodeId: asNodeId("b") },
    routing: "straight",
    waypoints: [],
    zIndex,
    style: {
      stroke: "#000",
      strokeWidth: 1,
      strokeDasharray: "solid",
      opacity: 1,
    },
  };
}

describe("isFrameStackNode", () => {
  it("is true only when the registered type has stackBand frame", () => {
    const registry = new DefaultNodeRegistry();
    registerFrameAndRect(registry);
    const frame = createNodeRecord({
      id: asNodeId("f1"),
      type: "frame",
      bounds: { x: 0, y: 0, width: 10, height: 10 },
    });
    const rect = createNodeRecord({
      id: asNodeId("r1"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 10, height: 10 },
    });
    expect(isFrameStackNode(frame, registry)).toBe(true);
    expect(isFrameStackNode(rect, registry)).toBe(false);
  });
});

describe("nextFrameBandZIndex", () => {
  it("returns 0 for an empty document", () => {
    const registry = new DefaultNodeRegistry();
    registerFrameAndRect(registry);
    expect(nextFrameBandZIndex(createEmptyDocument(), registry)).toBe(0);
  });

  it("places the next frame below existing non-frame nodes and connectors", () => {
    const registry = new DefaultNodeRegistry();
    registerFrameAndRect(registry);
    const frame = createNodeRecord({
      id: asNodeId("f1"),
      type: "frame",
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      zIndex: 0,
    });
    const rect = createNodeRecord({
      id: asNodeId("r1"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      zIndex: 5,
    });
    const doc = {
      ...createEmptyDocument(),
      nodes: [frame, rect],
      connectors: [connector(3)],
    };
    // Top of frame band is 1 (after frame at 0), still below min non-frame (3).
    expect(nextFrameBandZIndex(doc, registry)).toBe(1);
  });

  it("clamps to the bottom of the non-frame band when the gap is closed", () => {
    const registry = new DefaultNodeRegistry();
    registerFrameAndRect(registry);
    const frame = createNodeRecord({
      id: asNodeId("f1"),
      type: "frame",
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      zIndex: 0,
    });
    const rect = createNodeRecord({
      id: asNodeId("r1"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      zIndex: 1,
    });
    const doc = { ...createEmptyDocument(), nodes: [frame, rect] };
    expect(nextFrameBandZIndex(doc, registry)).toBe(1);
  });
});

describe("planFrameBandInsert", () => {
  it("bumps non-frame zIndexes when the frame band gap is closed", () => {
    const registry = new DefaultNodeRegistry();
    registerFrameAndRect(registry);
    const frame = createNodeRecord({
      id: asNodeId("f1"),
      type: "frame",
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      zIndex: 0,
    });
    const rect = createNodeRecord({
      id: asNodeId("r1"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      zIndex: 1,
    });
    const doc = { ...createEmptyDocument(), nodes: [frame, rect] };
    const plan = planFrameBandInsert(doc, registry, 1);
    expect(plan.firstZ).toBe(1);
    expect(plan.restBumps).toEqual([
      {
        kind: "node",
        id: asNodeId("r1"),
        previousZIndex: 1,
        newZIndex: 2,
      },
    ]);
  });

  it("leaves rest untouched when a gap remains", () => {
    const registry = new DefaultNodeRegistry();
    registerFrameAndRect(registry);
    const frame = createNodeRecord({
      id: asNodeId("f1"),
      type: "frame",
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      zIndex: 0,
    });
    const rect = createNodeRecord({
      id: asNodeId("r1"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      zIndex: 5,
    });
    const doc = { ...createEmptyDocument(), nodes: [frame, rect] };
    const plan = planFrameBandInsert(doc, registry, 1);
    expect(plan.firstZ).toBe(1);
    expect(plan.restBumps).toEqual([]);
  });
});
