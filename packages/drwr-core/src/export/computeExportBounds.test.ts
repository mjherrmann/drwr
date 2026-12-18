import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { computeExportBounds, computeExportBoundsFromDocument } from "./computeExportBounds";
import { createExportTestEngine } from "./testFixtures";
import { DEFAULT_EXPORT_PADDING_PX, EMPTY_EXPORT_BOUNDS } from "./types";
import { createEmptyDocument, createNodeRecord } from "../store";
import { DefaultConnectorRegistry, DefaultNodeRegistry } from "../plugins";
import { createTestRectNodeType } from "../render/testRect";
import { asNodeId } from "../types";

function rectContains(outer: { x: number; y: number; width: number; height: number }, inner: typeof outer): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

describe("computeExportBounds", () => {
  it("unions node corners and connector path points with default padding", () => {
    const { engine } = createExportTestEngine();
    const bounds = computeExportBounds(engine, "full");
    expect(bounds.width).toBeGreaterThan(0);
    expect(bounds.height).toBeGreaterThan(0);
    expect(bounds.x).toBeLessThanOrEqual(-DEFAULT_EXPORT_PADDING_PX);
    expect(bounds.y).toBeLessThanOrEqual(-DEFAULT_EXPORT_PADDING_PX);
  });

  it("selection bounds are contained within full diagram bounds", () => {
    const { engine, n2 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [n2.id], connectorIds: [], groupIds: [] });
    const full = computeExportBounds(engine, "full");
    const selected = computeExportBounds(engine, "selection");
    expect(rectContains(full, selected)).toBe(true);
  });

  it("accounts for rotated and scaled nodes", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const connectorRegistry = new DefaultConnectorRegistry();
    const doc = createEmptyDocument();
    const rotated = createNodeRecord({
      id: asNodeId("rot"),
      type: "platform.testRect",
      bounds: { x: 50, y: 50, width: 100, height: 40 },
      rotation: 45,
      scaleX: 1.5,
      scaleY: 0.8,
    });
    const subset = { ...doc, nodes: [rotated], connectors: [] };
    const bounds = computeExportBoundsFromDocument(subset, nodeRegistry, connectorRegistry, 0);
    expect(bounds.width).toBeGreaterThan(100);
    expect(bounds.height).toBeGreaterThan(40);
  });

  it("returns the empty fallback when there is no content", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const connectorRegistry = new DefaultConnectorRegistry();
    const bounds = computeExportBoundsFromDocument(
      createEmptyDocument(),
      nodeRegistry,
      connectorRegistry,
    );
    expect(bounds).toEqual(EMPTY_EXPORT_BOUNDS);
  });

  it("respects custom padding", () => {
    const { engine } = createExportTestEngine();
    const tight = computeExportBounds(engine, "full", 0);
    const padded = computeExportBounds(engine, "full", 32);
    expect(padded.width).toBe(tight.width + 64);
    expect(padded.height).toBe(tight.height + 64);
  });

  it("includes outside-top labels above the shape so export does not clip captions", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const connectorRegistry = new DefaultConnectorRegistry();
    const doc = createEmptyDocument();
    const frameLike = createNodeRecord({
      id: asNodeId("frame"),
      type: "platform.testRect",
      bounds: { x: 100, y: 100, width: 200, height: 120 },
      label: {
        text: "Section title\nsecond line",
        align: "left",
        verticalAlign: "above",
        fontSize: 18,
      },
    });
    const subset = { ...doc, nodes: [frameLike], connectors: [] };
    const shapeOnly = computeExportBoundsFromDocument(
      { ...subset, nodes: [{ ...frameLike, label: { text: "" } }] },
      nodeRegistry,
      connectorRegistry,
      0,
    );
    const withLabel = computeExportBoundsFromDocument(subset, nodeRegistry, connectorRegistry, 0);

    expect(withLabel.y).toBeLessThan(shapeOnly.y);
    expect(withLabel.y + withLabel.height).toBeGreaterThanOrEqual(shapeOnly.y + shapeOnly.height);
    // Multi-line 18px label + outside gap must extend more than default single-line padding would cover.
    expect(shapeOnly.y - withLabel.y).toBeGreaterThan(18);
  });

  it("Property 5: selection scope filtering keeps bounds within full export bounds", () => {
    fc.assert(
      fc.property(
        fc.subarray(["n1", "n2", "n3"] as const, { minLength: 1 }),
        (selectedIds) => {
          const { engine, n1, n2, n3 } = createExportTestEngine();
          const idMap = { n1: n1.id, n2: n2.id, n3: n3.id };
          engine.setSelection({
            nodeIds: selectedIds.map((key) => idMap[key]),
            connectorIds: [], groupIds: []
          });
          const full = computeExportBounds(engine, "full", 0);
          const selected = computeExportBounds(engine, "selection", 0);
          expect(rectContains(full, selected)).toBe(true);
        },
      ),
      { numRuns: 25 },
    );
  });
});
