/**
 * Smoke: NodeTypeDefinition remains valid when new optional flags are omitted.
 */

import { describe, expect, it } from "vitest";

import { asNodeId, type NodeRecord } from "../types";
import type { NodeRendererTriad, NodeTypeDefinition } from "./types";

const FULL_TRIAD: NodeRendererTriad = {
  svg: { drawLocal: () => {} },
  canvas2d: { drawLocal: () => {} },
  json: { serialize: () => ({}), deserialize: () => ({}) },
};

function stubNode(typeId: string): NodeRecord {
  return {
    id: asNodeId("n1"),
    type: typeId,
    bounds: { x: 0, y: 0, width: 10, height: 10 },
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
  };
}

describe("NodeTypeDefinition optional frame flags", () => {
  it("accepts a type definition with flags omitted", () => {
    const def: NodeTypeDefinition = {
      typeId: "smoke.basic",
      createDefault: () => stubNode("smoke.basic"),
      getPorts: () => [],
      renderers: FULL_TRIAD,
    };
    expect(def.defaultMajorGridSpan).toBeUndefined();
    expect(def.stackBand).toBeUndefined();
    expect(def.supportsRotation).toBeUndefined();
    expect(def.supportsContextMenu).toBeUndefined();
    expect(def.lockLabelAlignment).toBeUndefined();
    expect(def.createDefault().type).toBe("smoke.basic");
  });

  it("accepts a type definition with flags set", () => {
    const def: NodeTypeDefinition = {
      typeId: "smoke.frame",
      defaultMajorGridSpan: 5,
      stackBand: "frame",
      supportsRotation: false,
      supportsContextMenu: false,
      lockLabelAlignment: { align: "left", verticalAlign: "above" },
      createDefault: () => stubNode("smoke.frame"),
      getPorts: () => [],
      renderers: FULL_TRIAD,
    };
    expect(def.stackBand).toBe("frame");
    expect(def.supportsRotation).toBe(false);
    expect(def.supportsContextMenu).toBe(false);
    expect(def.lockLabelAlignment).toEqual({ align: "left", verticalAlign: "above" });
  });
});
