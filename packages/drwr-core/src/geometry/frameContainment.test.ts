/**
 * Spatial Frame_Contents — unit tests.
 */

import { describe, expect, it } from "vitest";

import { createEmptyDocument, createNodeRecord } from "../store";
import { asConnectorId, asNodeId } from "../types";

import {
  frameVisualAabb,
  nodeAabbCenter,
  pointInRectInclusive,
  resolveFrameContentConnectors,
  resolveFrameContents,
  translateConnectorGeometry,
} from "./frameContainment";

describe("nodeAabbCenter", () => {
  it("returns the geometric center of bounds", () => {
    expect(nodeAabbCenter({ x: 10, y: 20, width: 100, height: 40 })).toEqual({
      x: 60,
      y: 40,
    });
  });
});

describe("pointInRectInclusive", () => {
  const rect = { x: 0, y: 0, width: 100, height: 80 };

  it("includes interior and edge points", () => {
    expect(pointInRectInclusive({ x: 50, y: 40 }, rect)).toBe(true);
    expect(pointInRectInclusive({ x: 0, y: 0 }, rect)).toBe(true);
    expect(pointInRectInclusive({ x: 100, y: 80 }, rect)).toBe(true);
  });

  it("excludes points outside the AABB", () => {
    expect(pointInRectInclusive({ x: -0.1, y: 40 }, rect)).toBe(false);
    expect(pointInRectInclusive({ x: 50, y: 80.1 }, rect)).toBe(false);
  });
});

describe("frameVisualAabb", () => {
  it("expands with scale around the base-bounds center", () => {
    const frame = createNodeRecord({
      id: asNodeId("frame"),
      type: "frame",
      bounds: { x: 0, y: 0, width: 200, height: 200 },
      scaleX: 1.5,
      scaleY: 1.5,
    });
    // Scale about center (100,100): visual spans -50..250 on both axes.
    expect(frameVisualAabb(frame)).toEqual({ x: -50, y: -50, width: 300, height: 300 });
  });
});

describe("resolveFrameContents", () => {
  it("returns empty for a missing frame or empty document", () => {
    const empty = createEmptyDocument();
    expect(resolveFrameContents(empty, asNodeId("missing"))).toEqual([]);
  });

  it("includes centers inside and on the frame edge; excludes outside and self", () => {
    const frame = createNodeRecord({
      id: asNodeId("frame"),
      type: "frame",
      bounds: { x: 0, y: 0, width: 200, height: 200 },
    });
    const inside = createNodeRecord({
      id: asNodeId("inside"),
      type: "rectangle",
      bounds: { x: 50, y: 50, width: 40, height: 40 },
    });
    const onEdge = createNodeRecord({
      id: asNodeId("edge"),
      type: "rectangle",
      // center at (200, 100) — right edge of frame
      bounds: { x: 180, y: 80, width: 40, height: 40 },
    });
    const outside = createNodeRecord({
      id: asNodeId("outside"),
      type: "rectangle",
      bounds: { x: 250, y: 50, width: 40, height: 40 },
    });
    const doc = {
      ...createEmptyDocument(),
      nodes: [frame, inside, onEdge, outside],
    };

    expect(resolveFrameContents(doc, frame.id)).toEqual([inside.id, onEdge.id]);
  });

  it("uses visual AABB so scaled frames pick up centers outside Base_Bounds", () => {
    const frame = createNodeRecord({
      id: asNodeId("frame"),
      type: "frame",
      // Base 200×200; scale 1.5 → visual -50..250. Center (225,100) is outside
      // Base_Bounds but inside the visual frame (the "other side" after east resize).
      bounds: { x: 0, y: 0, width: 200, height: 200 },
      scaleX: 1.5,
      scaleY: 1,
    });
    const inVisual = createNodeRecord({
      id: asNodeId("in-visual"),
      type: "rectangle",
      bounds: { x: 205, y: 80, width: 40, height: 40 }, // center 225
    });
    const stillOutside = createNodeRecord({
      id: asNodeId("outside"),
      type: "rectangle",
      bounds: { x: 260, y: 80, width: 40, height: 40 }, // center 280
    });
    const doc = {
      ...createEmptyDocument(),
      nodes: [frame, inVisual, stillOutside],
    };

    expect(resolveFrameContents(doc, frame.id)).toEqual([inVisual.id]);
  });

  it("includes a nested frame once and never double-lists", () => {
    const outer = createNodeRecord({
      id: asNodeId("outer"),
      type: "frame",
      bounds: { x: 0, y: 0, width: 400, height: 400 },
    });
    const nested = createNodeRecord({
      id: asNodeId("nested"),
      type: "frame",
      bounds: { x: 40, y: 40, width: 100, height: 100 },
    });
    const child = createNodeRecord({
      id: asNodeId("child"),
      type: "rectangle",
      bounds: { x: 60, y: 60, width: 20, height: 20 },
    });
    const doc = {
      ...createEmptyDocument(),
      nodes: [outer, nested, child],
    };

    const contents = resolveFrameContents(doc, outer.id);
    expect(contents).toEqual([nested.id, child.id]);
    expect(new Set(contents).size).toBe(contents.length);
  });

  it("returns empty when the frame has no spatial members", () => {
    const frame = createNodeRecord({
      id: asNodeId("lonely"),
      type: "frame",
      bounds: { x: 0, y: 0, width: 100, height: 100 },
    });
    const far = createNodeRecord({
      id: asNodeId("far"),
      type: "rectangle",
      bounds: { x: 500, y: 500, width: 10, height: 10 },
    });
    const doc = { ...createEmptyDocument(), nodes: [frame, far] };
    expect(resolveFrameContents(doc, frame.id)).toEqual([]);
  });
});

describe("resolveFrameContentConnectors", () => {
  const style = {
    stroke: "#000",
    strokeWidth: 1,
    strokeDasharray: "solid" as const,
    opacity: 1,
  };

  it("includes connectors whose both ends are owned by contents", () => {
    const frame = createNodeRecord({
      id: asNodeId("frame"),
      type: "frame",
      bounds: { x: 0, y: 0, width: 300, height: 300 },
    });
    const a = createNodeRecord({
      id: asNodeId("a"),
      type: "rectangle",
      bounds: { x: 40, y: 40, width: 40, height: 40 },
    });
    const b = createNodeRecord({
      id: asNodeId("b"),
      type: "rectangle",
      bounds: { x: 120, y: 40, width: 40, height: 40 },
    });
    const outside = createNodeRecord({
      id: asNodeId("out"),
      type: "rectangle",
      bounds: { x: 400, y: 40, width: 40, height: 40 },
    });
    const insideConn = asConnectorId("in");
    const crossConn = asConnectorId("cross");
    const freeConn = asConnectorId("free");
    const doc = {
      ...createEmptyDocument(),
      nodes: [frame, a, b, outside],
      connectors: [
        {
          id: insideConn,
          type: "default",
          source: { kind: "port" as const, nodeId: a.id },
          target: { kind: "port" as const, nodeId: b.id },
          routing: "straight" as const,
          waypoints: [{ x: 100, y: 20 }],
          zIndex: 0,
          style,
        },
        {
          id: crossConn,
          type: "default",
          source: { kind: "port" as const, nodeId: a.id },
          target: { kind: "port" as const, nodeId: outside.id },
          routing: "straight" as const,
          waypoints: [],
          zIndex: 0,
          style,
        },
        {
          id: freeConn,
          type: "default",
          source: { kind: "free" as const, position: { x: 50, y: 200 } },
          target: { kind: "free" as const, position: { x: 150, y: 200 } },
          routing: "straight" as const,
          waypoints: [],
          zIndex: 0,
          style,
        },
      ],
    };

    const contents = resolveFrameContents(doc, frame.id);
    expect(contents).toEqual([a.id, b.id]);
    expect(resolveFrameContentConnectors(doc, frame.id, contents)).toEqual([
      insideConn,
      freeConn,
    ]);
  });
});

describe("translateConnectorGeometry", () => {
  it("offsets free ends and waypoints; leaves port ends alone", () => {
    const translated = translateConnectorGeometry(
      {
        source: { kind: "port", nodeId: asNodeId("a") },
        target: { kind: "free", position: { x: 10, y: 20 } },
        waypoints: [{ x: 5, y: 5 }],
      },
      3,
      4,
    );
    expect(translated.source).toEqual({ kind: "port", nodeId: asNodeId("a") });
    expect(translated.target).toEqual({ kind: "free", position: { x: 13, y: 24 } });
    expect(translated.waypoints).toEqual([{ x: 8, y: 9 }]);
  });
});
