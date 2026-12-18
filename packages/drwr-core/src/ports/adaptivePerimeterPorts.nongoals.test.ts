/**
 * Non-goals regression smoke (adaptive-perimeter-ports task 8.3).
 * Adaptive ports must not introduce document schema fields, rewrite shape snap,
 * or change crossings behavior.
 */
import { describe, expect, it } from "vitest";

import { createEmptyDocument } from "../store";
import { createNodeRecord } from "../store/factories";
import { asNodeId } from "../types";
import { adaptivePerimeterPorts, perimeterPorts } from "./index";

describe("adaptive perimeter ports — non-goals smoke", () => {
  it("does not add document schema fields for adaptive ports", () => {
    const doc = createEmptyDocument();
    expect(doc).not.toHaveProperty("portDensity");
    expect(doc).not.toHaveProperty("adaptivePorts");
    expect(doc.grid).toEqual(
      expect.objectContaining({
        gridUnitPx: expect.any(Number),
        snapEnabled: expect.any(Boolean),
      }),
    );
    expect(Object.keys(doc.grid).sort()).toEqual(["gridUnitPx", "snapEnabled"]);
  });

  it("keeps perimeterPorts as the fixed-16 oracle unrelated to adaptive offer size", () => {
    const node = createNodeRecord({
      id: asNodeId("oracle"),
      type: "rect",
      bounds: { x: 0, y: 0, width: 320, height: 96 },
    });
    expect(perimeterPorts(node)).toHaveLength(16);
    expect(adaptivePerimeterPorts(node, 16).length).not.toBe(16);
  });

  it("does not store offer-set metadata on node records", () => {
    const node = createNodeRecord({
      id: asNodeId("node"),
      type: "rect",
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    });
    expect(node).not.toHaveProperty("ports");
    expect(node).not.toHaveProperty("portOffer");
    expect(node).not.toHaveProperty("effectiveGridUnit");
  });
});
