import { describe, expect, it, vi } from "vitest";

import { DefaultNodeRegistry } from "./NodeRegistry";
import type { GetPortsContext, NodeRendererTriad, NodeTypeDefinition } from "./types";
import { asNodeId, type NodeRecord } from "../types";

const FULL_TRIAD: NodeRendererTriad = {
  svg: { drawLocal: () => {} },
  canvas2d: { drawLocal: () => {} },
  json: { serialize: () => ({}), deserialize: () => ({}) },
};

describe("DefaultNodeRegistry.getPorts", () => {
  it("forwards optional GetPortsContext to the type definition", () => {
    const getPorts = vi.fn((_node: NodeRecord, _ctx?: GetPortsContext) => []);
    const def: NodeTypeDefinition = {
      typeId: "ctx.node",
      createDefault: (): NodeRecord => ({
        id: asNodeId("n1"),
        type: "ctx.node",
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
        label: { text: "", align: "center", verticalAlign: "middle" },
      }),
      getPorts,
      renderers: FULL_TRIAD,
    };
    const registry = new DefaultNodeRegistry();
    registry.register(def);
    const node = def.createDefault();
    const ctx: GetPortsContext = { effectiveGridUnit: 32 };

    registry.getPorts(node, ctx);
    expect(getPorts).toHaveBeenCalledWith(node, ctx);

    registry.getPorts(node);
    expect(getPorts).toHaveBeenLastCalledWith(node, undefined);
  });
});
