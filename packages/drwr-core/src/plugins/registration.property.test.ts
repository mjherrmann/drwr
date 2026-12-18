import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { DefaultNodeRegistry } from "./NodeRegistry";
import type { NodeRendererTriad, NodeTypeDefinition } from "./types";
import { asNodeId, type NodeRecord } from "../types";

const FULL_TRIAD: NodeRendererTriad = {
  svg: { drawLocal: () => {} },
  canvas2d: { drawLocal: () => {} },
  json: { serialize: () => ({}), deserialize: () => ({}) },
};

function defWith(renderers: Partial<NodeRendererTriad>): NodeTypeDefinition {
  return {
    typeId: "prop.node",
    createDefault: (): NodeRecord => ({
      id: asNodeId("x"),
      type: "prop.node",
      bounds: { x: 0, y: 0, width: 1, height: 1 },
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      zIndex: 0,
      style: { fill: "#fff", stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", fillOpacity: 1, strokeOpacity: 1 },
      label: { text: "", align: "center", verticalAlign: "middle" },
    }),
    getPorts: () => [],
    renderers: renderers as NodeRendererTriad,
  };
}

describe("Property 3: renderer triad registration gate", () => {
  it("rejects any registration missing one or more adapters, accepts a full triad", () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), (svg, canvas2d, json) => {
        const renderers: Partial<NodeRendererTriad> = {
          ...(svg ? { svg: FULL_TRIAD.svg } : {}),
          ...(canvas2d ? { canvas2d: FULL_TRIAD.canvas2d } : {}),
          ...(json ? { json: FULL_TRIAD.json } : {}),
        };

        const registry = new DefaultNodeRegistry();
        const complete = svg && canvas2d && json;
        if (complete) {
          expect(() => registry.register(defWith(renderers))).not.toThrow();
        } else {
          expect(() => registry.register(defWith(renderers))).toThrow(/renderer adapter/);
        }
      }),
    );
  });
});
