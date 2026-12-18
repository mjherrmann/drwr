/**
 * Property tests for clipboard lifecycle.
 *
 * Property 6: Clipboard persists across paste operations
 * Property 7: Re-copy replaces clipboard contents
 *
 * **Validates: Requirements 7.1, 7.2, 7.3**
 */

import { describe, it, expect, afterEach } from "vitest";
import fc from "fast-check";
import {
  DiagramEngine,
  DefaultNodeRegistry,
  PluginHost,
  TOOL_CATEGORIES,
  asNodeId,
  asConnectorId,
  type NodeRecord,
  type ConnectorRecord,
  type ShapeStyle,
  type ConnectorStyle,
  type DiagramLabel,
  type LabelHorizontalAlign,
  type NodeTypeDefinition,
} from "@drwr/core";
import { applyCornerRadiusPayload } from "@drwr/plugin-shapes-basic";
import { pasteStyleTo } from "../pasteStyle";
import { copyStyleFrom } from "../copyStyle";
import type { ClipboardHolder } from "../contextMenu";
import type { StyleClipboard, LabelStyleSnapshot } from "../types";

// ---------------------------------------------------------------------------
// Test infrastructure
// ---------------------------------------------------------------------------

const NODE_TRIAD = {
  svg: { drawLocal: () => {} },
  canvas2d: { drawLocal: () => {} },
  json: { serialize: () => ({}), deserialize: () => ({}) },
};

function createCornerRadiusNodeDef(typeId: string): NodeTypeDefinition {
  return {
    typeId,
    createDefault: () => ({
      id: asNodeId("default"),
      type: typeId,
      bounds: { x: 0, y: 0, width: 80, height: 80 },
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      zIndex: 0,
      style: { fill: "#fff", stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", fillOpacity: 1, strokeOpacity: 1 },
      label: { text: "" },
    }),
    getPorts: () => [],
    renderers: NODE_TRIAD,
    supportedToolCategories: [TOOL_CATEGORIES.style, TOOL_CATEGORIES.cornerRadius],
  };
}

function createTestEngine(): DiagramEngine {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createCornerRadiusNodeDef("rectangle"));

  const pluginHost = new PluginHost({
    nodeRegistry,
    registerBuiltinTools: false,
  });

  return new DiagramEngine({ pluginHost });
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

function arbitraryConnectorStyle(): fc.Arbitrary<ConnectorStyle> {
  return fc.record({
    stroke: fc.hexaString({ minLength: 6, maxLength: 6 }).map((h) => `#${h}`),
    strokeWidth: fc.integer({ min: 1, max: 20 }),
    strokeDasharray: fc.constantFrom("solid", "dashed", "dotted", "4 2", "8 4"),
    opacity: fc.double({ min: 0, max: 1, noNaN: true }),
  });
}

function arbitraryLabelStyleSnapshot(): fc.Arbitrary<LabelStyleSnapshot> {
  return fc
    .record({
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
      const obj: Record<string, unknown> = {};
      if (r.fontSize !== undefined) obj.fontSize = r.fontSize;
      if (r.fontFamily !== undefined) obj.fontFamily = r.fontFamily;
      if (r.fontWeight !== undefined) obj.fontWeight = r.fontWeight;
      if (r.color !== undefined) obj.color = r.color;
      if (r.opacity !== undefined) obj.opacity = r.opacity;
      if (r.align !== undefined) obj.align = r.align;
      return obj as unknown as LabelStyleSnapshot;
    });
}

function arbitraryNodeClipboard(): fc.Arbitrary<StyleClipboard> {
  return fc
    .record({
      shapeStyle: arbitraryShapeStyle(),
      labelStyle: fc.option(arbitraryLabelStyleSnapshot(), { nil: undefined }),
      cornerRadius: fc.option(fc.integer({ min: 1, max: 50 }), { nil: undefined }),
    })
    .map((r) => {
      const obj: Record<string, unknown> = {
        sourceKind: "node",
        shapeStyle: r.shapeStyle,
      };
      if (r.labelStyle !== undefined) obj.labelStyle = r.labelStyle;
      if (r.cornerRadius !== undefined) obj.cornerRadius = r.cornerRadius;
      return obj as unknown as StyleClipboard;
    });
}

function arbitraryConnectorClipboard(): fc.Arbitrary<StyleClipboard> {
  return fc
    .record({
      connectorStyle: arbitraryConnectorStyle(),
      labelStyle: fc.option(arbitraryLabelStyleSnapshot(), { nil: undefined }),
    })
    .map((r) => {
      const obj: Record<string, unknown> = {
        sourceKind: "connector",
        connectorStyle: r.connectorStyle,
      };
      if (r.labelStyle !== undefined) obj.labelStyle = r.labelStyle;
      return obj as unknown as StyleClipboard;
    });
}

function arbitraryStyleClipboard(): fc.Arbitrary<StyleClipboard> {
  return fc.oneof(arbitraryNodeClipboard(), arbitraryConnectorClipboard());
}

function arbitraryNonEmptyLabel(): fc.Arbitrary<DiagramLabel> {
  return fc
    .record({
      text: fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim().length > 0),
      fontSize: fc.option(fc.integer({ min: 8, max: 72 }), { nil: undefined }),
      fontFamily: fc.option(fc.constantFrom("Arial", "Helvetica", "monospace"), { nil: undefined }),
      fontWeight: fc.option(fc.constantFrom(400, 700, 300), { nil: undefined }),
      color: fc.option(
        fc.hexaString({ minLength: 6, maxLength: 6 }).map((h) => `#${h}`),
        { nil: undefined },
      ),
      opacity: fc.option(fc.double({ min: 0, max: 1, noNaN: true }), { nil: undefined }),
    })
    .map((r) => {
      const obj: Record<string, unknown> = { text: r.text };
      if (r.fontSize !== undefined) obj.fontSize = r.fontSize;
      if (r.fontFamily !== undefined) obj.fontFamily = r.fontFamily;
      if (r.fontWeight !== undefined) obj.fontWeight = r.fontWeight;
      if (r.color !== undefined) obj.color = r.color;
      if (r.opacity !== undefined) obj.opacity = r.opacity;
      return obj as unknown as DiagramLabel;
    });
}

/** Generate a NodeRecord suitable for testing. */
function arbitraryNodeRecord(opts?: { idSuffix?: string }): fc.Arbitrary<NodeRecord> {
  const suffix = opts?.idSuffix ?? "n";
  return fc
    .record({
      style: arbitraryShapeStyle(),
      label: arbitraryNonEmptyLabel(),
    })
    .map((r) => ({
      id: asNodeId(`node-${suffix}`),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      zIndex: 0,
      style: r.style,
      label: r.label,
    }));
}

/** Generate a ConnectorRecord suitable for testing. */
function arbitraryConnectorRecord(opts?: { idSuffix?: string }): fc.Arbitrary<ConnectorRecord> {
  const suffix = opts?.idSuffix ?? "c";
  return fc
    .record({
      style: arbitraryConnectorStyle(),
      label: fc.option(arbitraryNonEmptyLabel(), { nil: undefined }),
    })
    .map((r) => {
      const rec: Record<string, unknown> = {
        id: asConnectorId(`conn-${suffix}`),
        type: "straight",
        source: { kind: "free" as const, position: { x: 0, y: 0 } },
        target: { kind: "free" as const, position: { x: 100, y: 100 } },
        routing: "straight" as const,
        waypoints: [] as readonly [],
        zIndex: 0,
        style: r.style,
      };
      if (r.label !== undefined) rec.label = r.label;
      return rec as unknown as ConnectorRecord;
    });
}

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

const createdNodeIds: string[] = [];

function setTestCornerRadius(nodeId: string, radius: number): void {
  applyCornerRadiusPayload(
    { id: nodeId } as unknown as NodeRecord,
    { cornerRadius: radius },
  );
}

afterEach(() => {
  for (const id of createdNodeIds) {
    setTestCornerRadius(id, 0);
  }
  createdNodeIds.length = 0;
});

// ---------------------------------------------------------------------------
// Property 6: Clipboard persists across paste operations
// ---------------------------------------------------------------------------

describe("Property 6: Clipboard persists across paste operations", () => {
  /**
   * **Validates: Requirements 7.1, 7.3**
   */

  it("clipboard contents unchanged after N paste operations", () => {
    fc.assert(
      fc.property(
        arbitraryStyleClipboard(),
        fc.integer({ min: 1, max: 5 }),
        arbitraryNodeRecord({ idSuffix: "p6" }),
        (clipboard, pasteCount, targetNode) => {
          const engine = createTestEngine();
          engine.documentStore.addNode(targetNode);
          createdNodeIds.push(String(targetNode.id));

          const holder: ClipboardHolder = { current: clipboard };

          // Deep snapshot of clipboard before pastes
          const snapshotBefore = JSON.parse(JSON.stringify(clipboard));

          // Perform N paste operations using the clipboard
          for (let i = 0; i < pasteCount; i++) {
            pasteStyleTo(
              engine,
              { nodeIds: [targetNode.id], connectorIds: [] },
              holder.current!,
            );
          }

          // Clipboard must be unchanged after all paste operations
          expect(holder.current).toEqual(snapshotBefore);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 7: Re-copy replaces clipboard contents
// ---------------------------------------------------------------------------

describe("Property 7: Re-copy replaces clipboard contents", () => {
  /**
   * **Validates: Requirements 7.2**
   */

  it("copying from B after A replaces clipboard with B's attributes (node sources)", () => {
    fc.assert(
      fc.property(
        arbitraryNodeRecord({ idSuffix: "a" }),
        arbitraryNodeRecord({ idSuffix: "b" }),
        (nodeA, nodeB) => {
          const holder: ClipboardHolder = { current: null };

          // Copy from A
          holder.current = copyStyleFrom({ kind: "node", node: nodeA });
          expect(holder.current.sourceKind).toBe("node");

          // Copy from B (should replace A entirely)
          holder.current = copyStyleFrom({ kind: "node", node: nodeB });

          // Clipboard now contains B's attributes, not A's
          expect(holder.current.sourceKind).toBe("node");
          expect(holder.current.shapeStyle).toEqual(nodeB.style);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("copying from B after A replaces clipboard with B's attributes (connector sources)", () => {
    fc.assert(
      fc.property(
        arbitraryConnectorRecord({ idSuffix: "a" }),
        arbitraryConnectorRecord({ idSuffix: "b" }),
        (connA, connB) => {
          const holder: ClipboardHolder = { current: null };

          // Copy from A
          holder.current = copyStyleFrom({ kind: "connector", connector: connA });
          expect(holder.current.sourceKind).toBe("connector");

          // Copy from B (should replace A entirely)
          holder.current = copyStyleFrom({ kind: "connector", connector: connB });

          // Clipboard now contains B's attributes only
          expect(holder.current.sourceKind).toBe("connector");
          expect(holder.current.connectorStyle).toEqual(connB.style);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("copying from different kind replaces clipboard entirely", () => {
    fc.assert(
      fc.property(
        arbitraryNodeRecord({ idSuffix: "x" }),
        arbitraryConnectorRecord({ idSuffix: "y" }),
        (nodeA, connB) => {
          const holder: ClipboardHolder = { current: null };

          // Copy from node A
          holder.current = copyStyleFrom({ kind: "node", node: nodeA });
          expect(holder.current.sourceKind).toBe("node");
          expect(holder.current.shapeStyle).toBeDefined();

          // Copy from connector B (replaces entirely, different kind)
          holder.current = copyStyleFrom({ kind: "connector", connector: connB });

          expect(holder.current.sourceKind).toBe("connector");
          expect(holder.current.connectorStyle).toEqual(connB.style);
          // shapeStyle from A is gone
          expect(holder.current.shapeStyle).toBeUndefined();
        },
      ),
      { numRuns: 100 },
    );
  });
});
