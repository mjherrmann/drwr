/**
 * Property-based tests for selection flip geometry (P1–P5).
 *
 * Validates: Design correctness properties from .kiro/specs/selection-flip/design.md
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { createNodeRecord } from "../store";
import {
  asConnectorId,
  asNodeId,
  type ConnectorRecord,
  type NodeId,
  type NodeRecord,
  type Point,
} from "../types";
import { computeFlipMoves, type FlipAxis } from "./flip";
import { selectionUnionAabb } from "./alignDistribute";
import { normalizeAngle } from "./rotation";

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const arbRect = fc.record({
  x: finite(-500, 500),
  y: finite(-500, 500),
  width: finite(1, 400),
  height: finite(1, 400),
});

const arbRotation = finite(0, 359.99);

const arbAxis: fc.Arbitrary<FlipAxis> = fc.constantFrom("horizontal" as const, "vertical" as const);

/** Array of 2+ nodes with unique IDs (resets counter per sample). */
const arbNodes: fc.Arbitrary<NodeRecord[]> = fc
  .array(fc.record({ bounds: arbRect, rotation: arbRotation }), { minLength: 2, maxLength: 8 })
  .map((items) =>
    items.map((item, i) =>
      createNodeRecord({
        id: asNodeId(`pbt-n${i}`),
        type: "basic.square",
        bounds: item.bounds,
        rotation: item.rotation,
      }),
    ),
  );

/** Single node arbitrary. */
const arbSingleNode: fc.Arbitrary<NodeRecord> = fc
  .record({ bounds: arbRect, rotation: arbRotation })
  .map(({ bounds, rotation }) =>
    createNodeRecord({
      id: asNodeId("pbt-single"),
      type: "basic.square",
      bounds,
      rotation,
    }),
  );

const arbPoint = fc.record({ x: finite(-500, 500), y: finite(-500, 500) });

/** Free connector with arbitrary endpoints and optional waypoints. */
const arbFreeConnector: fc.Arbitrary<ConnectorRecord> = fc
  .record({
    source: arbPoint,
    target: arbPoint,
    waypoints: fc.array(arbPoint, { minLength: 0, maxLength: 4 }),
  })
  .map(({ source, target, waypoints }) => ({
    id: asConnectorId("pbt-conn"),
    type: "line",
    source: { kind: "free" as const, position: source },
    target: { kind: "free" as const, position: target },
    routing: "straight" as const,
    waypoints,
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 2, strokeDasharray: "", opacity: 1 },
  }));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function idsOf(nodes: readonly NodeRecord[]): ReadonlySet<NodeId> {
  return new Set(nodes.map((n) => n.id));
}

/** Apply nodeEntries to produce updated nodes (bounds + rotation). */
function applyNodeEntries(
  nodes: readonly NodeRecord[],
  entries: readonly { nodeId: NodeId; nextBounds: { x: number; y: number; width: number; height: number }; nextRotation: number }[],
): NodeRecord[] {
  return nodes.map((n) => {
    const entry = entries.find((e) => e.nodeId === n.id);
    if (!entry) return n;
    return createNodeRecord({
      id: n.id,
      type: n.type,
      bounds: entry.nextBounds,
      rotation: entry.nextRotation,
    });
  });
}

function centerX(r: { x: number; width: number }): number {
  return r.x + r.width / 2;
}

function centerY(r: { y: number; height: number }): number {
  return r.y + r.height / 2;
}

// ---------------------------------------------------------------------------
// P1 — Involution: flip(flip(nodes)) === original (bounds + rotation)
// Validates: Requirements 1.1–1.5
// ---------------------------------------------------------------------------

describe("P1 — Involution", () => {
  it("flipping twice restores original bounds and rotation", () => {
    fc.assert(
      fc.property(arbNodes, arbAxis, (nodes, axis) => {
        const ids = idsOf(nodes);

        // First flip
        const { nodeEntries } = computeFlipMoves(axis, nodes, [], ids);
        const flippedNodes = applyNodeEntries(nodes, nodeEntries);

        // Second flip
        const { nodeEntries: secondEntries } = computeFlipMoves(axis, flippedNodes, [], ids);
        const restoredNodes = applyNodeEntries(flippedNodes, secondEntries);

        // Compare with originals
        for (let i = 0; i < nodes.length; i++) {
          const original = nodes[i]!;
          const restored = restoredNodes[i]!;
          expect(restored.bounds.x).toBeCloseTo(original.bounds.x, 5);
          expect(restored.bounds.y).toBeCloseTo(original.bounds.y, 5);
          expect(restored.bounds.width).toBeCloseTo(original.bounds.width, 5);
          expect(restored.bounds.height).toBeCloseTo(original.bounds.height, 5);
          expect(normalizeAngle(restored.rotation)).toBeCloseTo(
            normalizeAngle(original.rotation),
            5,
          );
        }
      }),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// P2 — Center invariance: selectionUnionAabb center unchanged after flip
// Validates: Requirements 1.1–1.2
// ---------------------------------------------------------------------------

describe("P2 — Center invariance", () => {
  it("selection AABB center is unchanged after flip", () => {
    fc.assert(
      fc.property(arbNodes, arbAxis, (nodes, axis) => {
        const ids = idsOf(nodes);
        const aabbBefore = selectionUnionAabb(nodes);
        expect(aabbBefore).not.toBeNull();

        const { nodeEntries } = computeFlipMoves(axis, nodes, [], ids);
        const flippedNodes = applyNodeEntries(nodes, nodeEntries);
        const aabbAfter = selectionUnionAabb(flippedNodes);
        expect(aabbAfter).not.toBeNull();

        expect(centerX(aabbAfter!)).toBeCloseTo(centerX(aabbBefore!), 5);
        expect(centerY(aabbAfter!)).toBeCloseTo(centerY(aabbBefore!), 5);
      }),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// P3 — Text readability: bounds width/height remain positive (no negative scale)
// Validates: Requirement 2.1
// ---------------------------------------------------------------------------

describe("P3 — Text readability", () => {
  it("output entries never have negative width or height (no negative scale)", () => {
    fc.assert(
      fc.property(arbNodes, arbAxis, (nodes, axis) => {
        const ids = idsOf(nodes);
        const { nodeEntries } = computeFlipMoves(axis, nodes, [], ids);

        for (const entry of nodeEntries) {
          expect(entry.nextBounds.width).toBeGreaterThan(0);
          expect(entry.nextBounds.height).toBeGreaterThan(0);
        }
      }),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// P4 — Single-node position: bounds.x/y unchanged for single-node selection
// Validates: Requirement 4.2
// ---------------------------------------------------------------------------

describe("P4 — Single-node position", () => {
  it("single node selection does not change bounds.x or bounds.y", () => {
    fc.assert(
      fc.property(arbSingleNode, arbAxis, (node, axis) => {
        const ids = new Set([node.id]);
        const { nodeEntries } = computeFlipMoves(axis, [node], [], ids);

        expect(nodeEntries).toHaveLength(1);
        const entry = nodeEntries[0]!;
        expect(entry.nextBounds.x).toBeCloseTo(node.bounds.x, 5);
        expect(entry.nextBounds.y).toBeCloseTo(node.bounds.y, 5);
      }),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// P5 — Connector mirror: free endpoint mirrors match node mirror axis
// Validates: Requirement 1.6
// ---------------------------------------------------------------------------

describe("P5 — Connector free-end mirror", () => {
  it("free endpoints mirror about the AABB center on the flip axis", () => {
    fc.assert(
      fc.property(arbNodes, arbFreeConnector, arbAxis, (nodes, connector, axis) => {
        const ids = idsOf(nodes);
        const aabb = selectionUnionAabb(nodes);
        expect(aabb).not.toBeNull();
        const center: Point = { x: centerX(aabb!), y: centerY(aabb!) };

        const { connectorEntries } = computeFlipMoves(axis, nodes, [connector], ids);
        expect(connectorEntries).toHaveLength(1);
        const entry = connectorEntries[0]!;

        // Source check
        const prevSource = connector.source;
        const nextSource = entry.nextSource;
        if (prevSource.kind === "free" && nextSource.kind === "free") {
          if (axis === "horizontal") {
            expect(nextSource.position.x + prevSource.position.x).toBeCloseTo(2 * center.x, 5);
            expect(nextSource.position.y).toBeCloseTo(prevSource.position.y, 5);
          } else {
            expect(nextSource.position.y + prevSource.position.y).toBeCloseTo(2 * center.y, 5);
            expect(nextSource.position.x).toBeCloseTo(prevSource.position.x, 5);
          }
        }

        // Target check
        const prevTarget = connector.target;
        const nextTarget = entry.nextTarget;
        if (prevTarget.kind === "free" && nextTarget.kind === "free") {
          if (axis === "horizontal") {
            expect(nextTarget.position.x + prevTarget.position.x).toBeCloseTo(2 * center.x, 5);
            expect(nextTarget.position.y).toBeCloseTo(prevTarget.position.y, 5);
          } else {
            expect(nextTarget.position.y + prevTarget.position.y).toBeCloseTo(2 * center.y, 5);
            expect(nextTarget.position.x).toBeCloseTo(prevTarget.position.x, 5);
          }
        }

        // Waypoints check
        for (let i = 0; i < connector.waypoints.length; i++) {
          const prevWp = connector.waypoints[i]!;
          const nextWp = entry.nextWaypoints[i]!;
          if (axis === "horizontal") {
            expect(nextWp.x + prevWp.x).toBeCloseTo(2 * center.x, 5);
            expect(nextWp.y).toBeCloseTo(prevWp.y, 5);
          } else {
            expect(nextWp.y + prevWp.y).toBeCloseTo(2 * center.y, 5);
            expect(nextWp.x).toBeCloseTo(prevWp.x, 5);
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});
