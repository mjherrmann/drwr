/**
 * Unit tests for resolvePointerLineEndpoint — port magnet vs grid snap.
 */

import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { DefaultNodeRegistry } from "../plugins";
import { createEmptyDocument, createNodeRecord } from "../store";
import { asNodeId } from "../types";
import { resolvePointerLineEndpoint } from "./lineEndpoint";
import { snapPoint } from "./grid";

function registryWithSquare(): DefaultNodeRegistry {
  const registry = new DefaultNodeRegistry();
  registry.register({
    typeId: "square",
    createDefault: (partial) =>
      createNodeRecord({
        id: partial?.id ?? asNodeId("x"),
        type: "square",
        bounds: partial?.bounds ?? { x: 0, y: 0, width: 80, height: 80 },
      }),
    getPorts: () => [
      { id: "east", local: { x: 80, y: 40 } },
      { id: "west", local: { x: 0, y: 40 } },
    ],
    renderers: {
      svg: { drawLocal: () => undefined },
      canvas2d: { drawLocal: () => undefined },
      json: { serialize: () => ({}), deserialize: () => ({}) },
    },
  });
  return registry;
}

describe("resolvePointerLineEndpoint", () => {
  it("prefers port magnet over grid snap", () => {
    const registry = registryWithSquare();
    const doc = {
      ...createEmptyDocument(),
      nodes: [
        createNodeRecord({
          id: asNodeId("n1"),
          type: "square",
          bounds: { x: 0, y: 0, width: 80, height: 80 },
        }),
      ],
      grid: { gridUnitPx: 16, snapEnabled: true },
    };
    // Near east port (80, 40) but not on a grid point.
    const resolved = resolvePointerLineEndpoint({
      document: doc,
      nodeRegistry: registry,
      world: { x: 78, y: 41 },
      zoom: 1,
      snapEnabled: true,
      effectiveGridUnit: 16,
    });
    expect(resolved.endpoint.kind).toBe("port");
    if (resolved.endpoint.kind === "port") {
      expect(resolved.endpoint.portId).toBe("east");
    }
  });

  it("grid-snaps free ends when snapEnabled", () => {
    const registry = registryWithSquare();
    const doc = {
      ...createEmptyDocument(),
      nodes: [],
      grid: { gridUnitPx: 16, snapEnabled: true },
    };
    const world = { x: 23, y: 41 };
    const resolved = resolvePointerLineEndpoint({
      document: doc,
      nodeRegistry: registry,
      world,
      zoom: 1,
      snapEnabled: true,
      effectiveGridUnit: 16,
    });
    expect(resolved.endpoint.kind).toBe("free");
    expect(resolved.position).toEqual(snapPoint(world, 16));
  });

  it("Property 3: free position matches snapPoint when enabled", () => {
    const registry = registryWithSquare();
    fc.assert(
      fc.property(fc.float({ min: -200, max: 200, noNaN: true }), fc.float({ min: -200, max: 200, noNaN: true }), (x, y) => {
        const doc = {
          ...createEmptyDocument(),
          nodes: [],
          grid: { gridUnitPx: 16, snapEnabled: true },
        };
        const world = { x, y };
        const resolved = resolvePointerLineEndpoint({
          document: doc,
          nodeRegistry: registry,
          world,
          zoom: 1,
          snapEnabled: true,
          effectiveGridUnit: 16,
        });
        expect(resolved.endpoint.kind).toBe("free");
        expect(resolved.position).toEqual(snapPoint(world, 16));
      }),
      { numRuns: 32 },
    );
  });
});
