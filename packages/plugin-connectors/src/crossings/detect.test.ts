import { describe, expect, it } from "vitest";

import { asConnectorId, asDocumentId, createEmptyDocument } from "@drwr/core";

import { prepareConnectorCrossings } from "./batchDraw";
import { jumpRadius } from "./config";
import { detectProperCrossings } from "./detect";
import { buildCubicSegments, sampleBezierChain } from "../routing/bezier";

describe("detectProperCrossings", () => {
  it("detects a proper crossing between two straights", () => {
    const events = detectProperCrossings(
      [
        {
          id: asConnectorId("h"),
          points: [
            { x: 0, y: 50 },
            { x: 100, y: 50 },
          ],
        },
        {
          id: asConnectorId("v"),
          points: [
            { x: 50, y: 0 },
            { x: 50, y: 100 },
          ],
        },
      ],
      { vertexExclusion: 1 },
    );
    expect(events).toHaveLength(1);
    expect(events[0]!.lowerId).toBe(asConnectorId("h"));
    expect(events[0]!.upperId).toBe(asConnectorId("v"));
    expect(events[0]!.point.x).toBeCloseTo(50);
    expect(events[0]!.point.y).toBeCloseTo(50);
  });

  it("assigns upper/lower from paint-order array position", () => {
    const events = detectProperCrossings(
      [
        {
          id: asConnectorId("first"),
          points: [
            { x: 0, y: 10 },
            { x: 100, y: 10 },
          ],
        },
        {
          id: asConnectorId("second"),
          points: [
            { x: 40, y: 0 },
            { x: 40, y: 40 },
          ],
        },
      ],
      { vertexExclusion: 1 },
    );
    expect(events[0]!.lowerId).toBe(asConnectorId("first"));
    expect(events[0]!.upperId).toBe(asConnectorId("second"));
  });

  it("ignores shared-endpoint T junctions", () => {
    const events = detectProperCrossings(
      [
        {
          id: asConnectorId("stem"),
          points: [
            { x: 0, y: 0 },
            { x: 50, y: 0 },
          ],
        },
        {
          id: asConnectorId("bar"),
          points: [
            { x: 50, y: -20 },
            { x: 50, y: 20 },
          ],
        },
      ],
      { vertexExclusion: 1 },
    );
    expect(events).toHaveLength(0);
  });

  it("ignores collinear overlap", () => {
    const events = detectProperCrossings(
      [
        {
          id: asConnectorId("a"),
          points: [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
          ],
        },
        {
          id: asConnectorId("b"),
          points: [
            { x: 40, y: 0 },
            { x: 140, y: 0 },
          ],
        },
      ],
      { vertexExclusion: 1 },
    );
    expect(events).toHaveLength(0);
  });

  it("excludes crossings near path elbows", () => {
    // Cross just after an elbow — within exclusion of the vertex at (50,0)/(50,50) corner.
    const events = detectProperCrossings(
      [
        {
          id: asConnectorId("elbow"),
          points: [
            { x: 0, y: 0 },
            { x: 50, y: 0 },
            { x: 50, y: 100 },
          ],
        },
        {
          id: asConnectorId("cross"),
          points: [
            { x: 40, y: 5 },
            { x: 60, y: 5 },
          ],
        },
      ],
      { vertexExclusion: 10 },
    );
    expect(events).toHaveLength(0);
  });

  it("detects crossings on a sampled bezier-like polyline", () => {
    // Sampled curves that still cross transversely near the middle of both paths.
    const horizontal = Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      return { x: t * 100, y: 50 + Math.sin(t * Math.PI) * 8 };
    });
    const vertical = Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      return { x: 50 + Math.sin(t * Math.PI) * 8, y: t * 100 };
    });
    const events = detectProperCrossings(
      [
        { id: asConnectorId("h"), points: horizontal },
        { id: asConnectorId("v"), points: vertical },
      ],
      { vertexExclusion: 1 },
    );
    expect(events.length).toBeGreaterThanOrEqual(1);
    expect(events[0]!.lowerId).toBe(asConnectorId("h"));
    expect(events[0]!.upperId).toBe(asConnectorId("v"));
  });

  it("keeps dense bezier crossings under jumpRadius exclusion", () => {
    // Regression: treating every sample as a vertex excluded nearly all curved crossings.
    const segsA = buildCubicSegments(
      [
        { x: 0, y: 80 },
        { x: 200, y: 40 },
      ],
      { source: { x: 1, y: 0 }, target: { x: 1, y: 0 } },
    );
    const segsB = buildCubicSegments(
      [
        { x: 0, y: 20 },
        { x: 200, y: 100 },
      ],
      { source: { x: 1, y: 0 }, target: { x: 1, y: 0 } },
    );
    const a = sampleBezierChain(segsA);
    const b = sampleBezierChain(segsB);
    const events = detectProperCrossings(
      [
        { id: asConnectorId("a"), points: a },
        { id: asConnectorId("b"), points: b },
      ],
      { vertexExclusion: jumpRadius(2) },
    );
    expect(events.length).toBeGreaterThanOrEqual(1);

    const baseDoc = createEmptyDocument({ id: asDocumentId("crossing-bezier") });
    const doc = {
      ...baseDoc,
      defaults: { ...baseDoc.defaults,
        fill: "#ffffff",stroke:"#ffffff",strokeWidth:4, connectorCrossing: "jump" as const,
        labelFontSize: 12,       // Add this
        labelFontFamily: "Arial", // Add if TS complains next
        labelFontWeight: 400,     // Add if TS complains next
        labelColor: "black"       // Add if TS complains next
      },
    };
    const prepared = prepareConnectorCrossings(
      doc,
      new Map([
        [asConnectorId("a"), { points: a, strokeWidth: 2, zIndex: 0, documentIndex: 0 }],
        [asConnectorId("b"), { points: b, strokeWidth: 2, zIndex: 1, documentIndex: 1 }],
      ]),
    );
    expect(prepared.size).toBeGreaterThan(0);
    expect(
      [...prepared.values()].some((stroke) => stroke.opcodes.some((op) => op.op === "arc")),
    ).toBe(true);
  });
});
