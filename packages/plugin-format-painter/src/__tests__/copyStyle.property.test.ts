/**
 * Property tests for copyStyleFrom.
 *
 * Property 1: Copy from node captures all applicable attributes
 * Property 2: Copy from connector captures all applicable attributes
 *
 * **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 2.1, 2.2**
 */

import { describe, it, expect, afterEach } from "vitest";
import fc from "fast-check";
import {
  asNodeId,
  asConnectorId,
  type NodeRecord,
  type ConnectorRecord,
  type ShapeStyle,
  type ConnectorStyle,
  type DiagramLabel,
  type LabelHorizontalAlign,
} from "@drwr/core";
import { applyCornerRadiusPayload } from "@drwr/plugin-shapes-basic";
import { copyStyleFrom } from "../copyStyle";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Set corner radius for a node in the adapter map (test utility). */
function setTestCornerRadius(nodeId: string, radius: number): void {
  applyCornerRadiusPayload(
    { id: nodeId } as unknown as import("@drwr/core").NodeRecord,
    { cornerRadius: radius },
  );
}

// ---------------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------------

function arbitraryShapeStyle(): fc.Arbitrary<ShapeStyle> {
  return fc.record({
    fill: fc.hexaString({ minLength: 6, maxLength: 6 }).map((h) => `#${h}`),
    stroke: fc.hexaString({ minLength: 6, maxLength: 6 }).map((h) => `#${h}`),
    strokeWidth: fc.integer({ min: 1, max: 20 }),
    strokeDasharray: fc.constantFrom("solid", "dashed", "dotted", "4 2", "8 4"),
    fillOpacity: fc.double({ min: 0, max: 1, noNaN: true }),
    strokeOpacity: fc.double({ min: 0, max: 1, noNaN: true }),
  });
}

function arbitraryLabelStyle(): fc.Arbitrary<DiagramLabel> {
  return fc
    .record({
      text: fc.string({ minLength: 1, maxLength: 50 }).filter((s) => s.trim().length > 0),
      fontSize: fc.option(fc.integer({ min: 8, max: 72 }), { nil: undefined }),
      fontFamily: fc.option(fc.constantFrom("Arial", "Helvetica", "monospace"), { nil: undefined }),
      fontWeight: fc.option(fc.constantFrom(400, 700, 300), { nil: undefined }),
      color: fc.option(
        fc.hexaString({ minLength: 6, maxLength: 6 }).map((h) => `#${h}`),
        { nil: undefined },
      ),
      opacity: fc.option(fc.double({ min: 0, max: 1, noNaN: true }), { nil: undefined }),
      align: fc.option(
        fc.constantFrom("left" as LabelHorizontalAlign, "center" as LabelHorizontalAlign, "right" as LabelHorizontalAlign),
        { nil: undefined },
      ),
    })
    .map((r) => {
      // Build label without undefined keys to satisfy exactOptionalPropertyTypes
      const obj: Record<string, unknown> = { text: r.text };
      if (r.fontSize !== undefined) obj.fontSize = r.fontSize;
      if (r.fontFamily !== undefined) obj.fontFamily = r.fontFamily;
      if (r.fontWeight !== undefined) obj.fontWeight = r.fontWeight;
      if (r.color !== undefined) obj.color = r.color;
      if (r.opacity !== undefined) obj.opacity = r.opacity;
      if (r.align !== undefined) obj.align = r.align;
      return obj as unknown as DiagramLabel;
    });
}

function arbitraryEmptyLabel(): fc.Arbitrary<DiagramLabel> {
  return fc.constantFrom("", "   ", "\t", "\n").map((text) => ({ text }));
}

function arbitraryNodeRecord(
  style: fc.Arbitrary<ShapeStyle>,
  label: fc.Arbitrary<DiagramLabel>,
): fc.Arbitrary<NodeRecord> {
  return fc.record({
    id: fc.string({ minLength: 1, maxLength: 10 }).map(asNodeId),
    type: fc.constantFrom("rectangle", "square", "circle", "diamond"),
    bounds: fc.record({
      x: fc.integer({ min: 0, max: 1000 }),
      y: fc.integer({ min: 0, max: 1000 }),
      width: fc.integer({ min: 10, max: 500 }),
      height: fc.integer({ min: 10, max: 500 }),
    }),
    rotation: fc.constant(0),
    scaleX: fc.constant(1),
    scaleY: fc.constant(1),
    zIndex: fc.constant(0),
    style,
    label,
  });
}

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

const createdNodeIds: string[] = [];

afterEach(() => {
  for (const id of createdNodeIds) {
    setTestCornerRadius(id, 0);
  }
  createdNodeIds.length = 0;
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Property 1: Copy from node captures all applicable attributes", () => {
  it("shapeStyle is always captured", () => {
    fc.assert(
      fc.property(
        arbitraryNodeRecord(arbitraryShapeStyle(), arbitraryLabelStyle()),
        (node) => {
          const clipboard = copyStyleFrom({ kind: "node", node });
          expect(clipboard.sourceKind).toBe("node");
          expect(clipboard.shapeStyle).toEqual(node.style);
        },
      ),
    );
  });

  it("labelStyle captured when text is non-empty", () => {
    fc.assert(
      fc.property(
        arbitraryNodeRecord(arbitraryShapeStyle(), arbitraryLabelStyle()),
        (node) => {
          const clipboard = copyStyleFrom({ kind: "node", node });

          expect(clipboard.labelStyle).toBeDefined();

          const expected: Record<string, unknown> = {};
          if (node.label.fontSize !== undefined) expected.fontSize = node.label.fontSize;
          if (node.label.fontFamily !== undefined) expected.fontFamily = node.label.fontFamily;
          if (node.label.fontWeight !== undefined) expected.fontWeight = node.label.fontWeight;
          if (node.label.color !== undefined) expected.color = node.label.color;
          if (node.label.opacity !== undefined) expected.opacity = node.label.opacity;
          if (node.label.align !== undefined) expected.align = node.label.align;

          expect(clipboard.labelStyle).toEqual(expected);
        },
      ),
    );
  });

  it("labelStyle not captured when text is empty/whitespace", () => {
    fc.assert(
      fc.property(
        arbitraryNodeRecord(arbitraryShapeStyle(), arbitraryEmptyLabel()),
        (node) => {
          const clipboard = copyStyleFrom({ kind: "node", node });
          expect(clipboard.labelStyle).toBeUndefined();
        },
      ),
    );
  });

  it("cornerRadius captured when > 0", () => {
    fc.assert(
      fc.property(
        arbitraryNodeRecord(arbitraryShapeStyle(), arbitraryLabelStyle()),
        fc.integer({ min: 1, max: 100 }),
        (node, radius) => {
          const nodeIdStr = String(node.id);
          setTestCornerRadius(nodeIdStr, radius);
          createdNodeIds.push(nodeIdStr);

          const clipboard = copyStyleFrom({ kind: "node", node });
          expect(clipboard.cornerRadius).toBe(radius);
        },
      ),
    );
  });

  it("cornerRadius not captured when 0", () => {
    fc.assert(
      fc.property(
        arbitraryNodeRecord(arbitraryShapeStyle(), arbitraryLabelStyle()),
        (node) => {
          // Ensure no radius is set (default is 0)
          setTestCornerRadius(String(node.id), 0);

          const clipboard = copyStyleFrom({ kind: "node", node });
          expect(clipboard.cornerRadius).toBeUndefined();
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Connector Generators
// ---------------------------------------------------------------------------

function arbitraryConnectorStyle(): fc.Arbitrary<ConnectorStyle> {
  return fc.record({
    stroke: fc.hexaString({ minLength: 6, maxLength: 6 }).map((h) => `#${h}`),
    strokeWidth: fc.integer({ min: 1, max: 20 }),
    strokeDasharray: fc.constantFrom("solid", "dashed", "dotted", "4 2", "8 4"),
    opacity: fc.double({ min: 0, max: 1, noNaN: true }),
  });
}

function arbitraryConnectorRecord(
  style: fc.Arbitrary<ConnectorStyle>,
  label?: fc.Arbitrary<DiagramLabel | undefined>,
): fc.Arbitrary<ConnectorRecord> {
  const labelArb = label ?? fc.constant(undefined as DiagramLabel | undefined);
  return fc
    .record({
      id: fc.string({ minLength: 1, maxLength: 10 }).map(asConnectorId),
      type: fc.constant("straight"),
      source: fc.record({
        kind: fc.constant("free" as const),
        position: fc.record({ x: fc.integer({ min: 0, max: 1000 }), y: fc.integer({ min: 0, max: 1000 }) }),
      }),
      target: fc.record({
        kind: fc.constant("free" as const),
        position: fc.record({ x: fc.integer({ min: 0, max: 1000 }), y: fc.integer({ min: 0, max: 1000 }) }),
      }),
      routing: fc.constant("straight" as const),
      waypoints: fc.constant([] as readonly []),
      zIndex: fc.constant(0),
      style,
      label: labelArb,
    })
    .map((r) => {
      const rec: Record<string, unknown> = {
        id: r.id,
        type: r.type,
        source: r.source,
        target: r.target,
        routing: r.routing,
        waypoints: r.waypoints,
        zIndex: r.zIndex,
        style: r.style,
      };
      if (r.label !== undefined) rec.label = r.label;
      return rec as unknown as ConnectorRecord;
    });
}

// ---------------------------------------------------------------------------
// Property 2: Copy from connector captures all applicable attributes
// ---------------------------------------------------------------------------

describe("Property 2: Copy from connector captures all applicable attributes", () => {
  it("connectorStyle is always captured", () => {
    fc.assert(
      fc.property(
        arbitraryConnectorRecord(arbitraryConnectorStyle()),
        (connector) => {
          const clipboard = copyStyleFrom({ kind: "connector", connector });
          expect(clipboard.sourceKind).toBe("connector");
          expect(clipboard.connectorStyle).toEqual(connector.style);
        },
      ),
    );
  });

  it("labelStyle captured when connector has label with non-empty text", () => {
    fc.assert(
      fc.property(
        arbitraryConnectorRecord(arbitraryConnectorStyle(), arbitraryLabelStyle().map((l) => l as DiagramLabel | undefined)),
        (connector) => {
          const clipboard = copyStyleFrom({ kind: "connector", connector });
          expect(clipboard.labelStyle).toBeDefined();

          const label = connector.label!;
          const expected: Record<string, unknown> = {};
          if (label.fontSize !== undefined) expected.fontSize = label.fontSize;
          if (label.fontFamily !== undefined) expected.fontFamily = label.fontFamily;
          if (label.fontWeight !== undefined) expected.fontWeight = label.fontWeight;
          if (label.color !== undefined) expected.color = label.color;
          if (label.opacity !== undefined) expected.opacity = label.opacity;
          if (label.align !== undefined) expected.align = label.align;

          expect(clipboard.labelStyle).toEqual(expected);
        },
      ),
    );
  });

  it("labelStyle not captured when connector has no label", () => {
    fc.assert(
      fc.property(
        arbitraryConnectorRecord(arbitraryConnectorStyle(), fc.constant(undefined)),
        (connector) => {
          const clipboard = copyStyleFrom({ kind: "connector", connector });
          expect(clipboard.labelStyle).toBeUndefined();
        },
      ),
    );
  });

  it("labelStyle not captured when connector label text is empty/whitespace", () => {
    fc.assert(
      fc.property(
        arbitraryConnectorRecord(
          arbitraryConnectorStyle(),
          arbitraryEmptyLabel().map((l) => l as DiagramLabel | undefined),
        ),
        (connector) => {
          const clipboard = copyStyleFrom({ kind: "connector", connector });
          expect(clipboard.labelStyle).toBeUndefined();
        },
      ),
    );
  });
});
