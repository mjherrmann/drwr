/**
 * Property tests for pasteStyleTo.
 *
 * Property 3: Paste onto node applies all compatible same-kind attributes
 * Property 4: Cross-kind mapping preserves compatible stroke attributes
 * Property 5: Multi-selection paste applies per-element-kind rules
 *
 * **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 5.1, 5.2**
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
import {
  getCornerRadius,
  applyCornerRadiusPayload,
} from "@drwr/plugin-shapes-basic";
import { pasteStyleTo } from "../pasteStyle";
import type { StyleClipboard, LabelStyleSnapshot } from "../types";

// ---------------------------------------------------------------------------
// Test infrastructure
// ---------------------------------------------------------------------------

const NODE_TRIAD = {
  svg: { drawLocal: () => {} },
  canvas2d: { drawLocal: () => {} },
  json: { serialize: () => ({}), deserialize: () => ({}) },
};

/** Node type that supports cornerRadius. */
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

/** Node type that does NOT support cornerRadius. */
function createNoCornerRadiusNodeDef(typeId: string): NodeTypeDefinition {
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
    supportedToolCategories: [TOOL_CATEGORIES.style],
  };
}

/** Create a DiagramEngine with registered node types for testing. */
function createTestEngine(): DiagramEngine {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createCornerRadiusNodeDef("rectangle"));
  nodeRegistry.register(createCornerRadiusNodeDef("square"));
  nodeRegistry.register(createNoCornerRadiusNodeDef("circle"));
  nodeRegistry.register(createNoCornerRadiusNodeDef("diamond"));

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

/** Generate a DiagramLabel with non-empty text (target has visible label). */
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

/** Generate a target NodeRecord with a specific type and unique id suffix. */
function arbitraryTargetNode(opts?: { type?: string; idSuffix?: string }): fc.Arbitrary<NodeRecord> {
  const type = opts?.type ?? "rectangle";
  const suffix = opts?.idSuffix ?? "t";
  return fc
    .record({
      style: arbitraryShapeStyle(),
      label: arbitraryNonEmptyLabel(),
    })
    .map((r) => ({
      id: asNodeId(`node-${suffix}`),
      type,
      bounds: { x: 0, y: 0, width: 100, height: 80 },
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      zIndex: 0,
      style: r.style,
      label: r.label,
    }));
}

/** Generate a target ConnectorRecord with a unique id suffix. */
function arbitraryTargetConnector(opts?: { idSuffix?: string }): fc.Arbitrary<ConnectorRecord> {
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
// Cleanup tracking
// ---------------------------------------------------------------------------

const createdNodeIds: string[] = [];

/** Set corner radius for a node in the adapter map (test utility). */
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
// Property 3: Paste onto node applies all compatible same-kind attributes
// ---------------------------------------------------------------------------

describe("Property 3: Paste onto node applies all compatible same-kind attributes", () => {
  /**
   * **Validates: Requirements 3.1, 3.2, 3.3, 3.4**
   */

  it("applies shapeStyle from clipboard to target node", () => {
    fc.assert(
      fc.property(
        arbitraryNodeClipboard(),
        arbitraryTargetNode({ type: "rectangle", idSuffix: "p3a" }),
        (clipboard, targetNode) => {
          const engine = createTestEngine();
          engine.documentStore.addNode(targetNode);
          createdNodeIds.push(String(targetNode.id));

          pasteStyleTo(engine, { nodeIds: [targetNode.id], connectorIds: [] }, clipboard);

          const doc = engine.documentStore.getDocument();
          const result = doc.nodes.find((n) => n.id === targetNode.id)!;
          expect(result.style).toEqual(clipboard.shapeStyle);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("applies labelStyle to target node when target has non-empty label", () => {
    fc.assert(
      fc.property(
        arbitraryNodeClipboard().filter((c) => c.labelStyle !== undefined),
        arbitraryTargetNode({ type: "rectangle", idSuffix: "p3b" }),
        (clipboard, targetNode) => {
          const engine = createTestEngine();
          engine.documentStore.addNode(targetNode);
          createdNodeIds.push(String(targetNode.id));

          pasteStyleTo(engine, { nodeIds: [targetNode.id], connectorIds: [] }, clipboard);

          const doc = engine.documentStore.getDocument();
          const result = doc.nodes.find((n) => n.id === targetNode.id)!;

          // Each defined field in labelStyle should be applied to the result label
          const ls = clipboard.labelStyle!;
          if (ls.fontSize !== undefined) expect(result.label.fontSize).toBe(ls.fontSize);
          if (ls.fontFamily !== undefined) expect(result.label.fontFamily).toBe(ls.fontFamily);
          if (ls.fontWeight !== undefined) expect(result.label.fontWeight).toBe(ls.fontWeight);
          if (ls.color !== undefined) expect(result.label.color).toBe(ls.color);
          if (ls.opacity !== undefined) expect(result.label.opacity).toBe(ls.opacity);
          if (ls.align !== undefined) expect(result.label.align).toBe(ls.align);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("applies cornerRadius when target type supports it", () => {
    fc.assert(
      fc.property(
        arbitraryNodeClipboard().filter((c) => c.cornerRadius !== undefined),
        arbitraryTargetNode({ type: "rectangle", idSuffix: "p3c" }),
        (clipboard, targetNode) => {
          const engine = createTestEngine();
          engine.documentStore.addNode(targetNode);
          createdNodeIds.push(String(targetNode.id));

          pasteStyleTo(engine, { nodeIds: [targetNode.id], connectorIds: [] }, clipboard);

          const doc = engine.documentStore.getDocument();
          const resultNode = doc.nodes.find((n) => n.id === targetNode.id)!;
          expect(getCornerRadius(resultNode)).toBe(clipboard.cornerRadius);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("skips cornerRadius when target type does NOT support it", () => {
    fc.assert(
      fc.property(
        arbitraryNodeClipboard().filter((c) => c.cornerRadius !== undefined),
        arbitraryTargetNode({ type: "circle", idSuffix: "p3d" }),
        (clipboard, targetNode) => {
          const engine = createTestEngine();
          engine.documentStore.addNode(targetNode);
          createdNodeIds.push(String(targetNode.id));

          pasteStyleTo(engine, { nodeIds: [targetNode.id], connectorIds: [] }, clipboard);

          const doc = engine.documentStore.getDocument();
          const resultNode = doc.nodes.find((n) => n.id === targetNode.id)!;
          // cornerRadius should remain 0 (not applied)
          expect(getCornerRadius(resultNode)).toBe(0);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 4: Cross-kind mapping preserves compatible stroke attributes
// ---------------------------------------------------------------------------

describe("Property 4: Cross-kind mapping preserves compatible stroke attributes", () => {
  /**
   * **Validates: Requirements 3.5, 4.3**
   */

  it("connector clipboard → node: only stroke, strokeWidth, strokeDasharray transfer", () => {
    fc.assert(
      fc.property(
        arbitraryConnectorClipboard(),
        arbitraryTargetNode({ type: "rectangle", idSuffix: "p4a" }),
        (clipboard, targetNode) => {
          const engine = createTestEngine();
          engine.documentStore.addNode(targetNode);
          createdNodeIds.push(String(targetNode.id));

          const originalStyle = { ...targetNode.style };

          pasteStyleTo(engine, { nodeIds: [targetNode.id], connectorIds: [] }, clipboard);

          const doc = engine.documentStore.getDocument();
          const result = doc.nodes.find((n) => n.id === targetNode.id)!;

          // Transferred fields
          expect(result.style.stroke).toBe(clipboard.connectorStyle!.stroke);
          expect(result.style.strokeWidth).toBe(clipboard.connectorStyle!.strokeWidth);
          expect(result.style.strokeDasharray).toBe(clipboard.connectorStyle!.strokeDasharray);

          // Unchanged fields
          expect(result.style.fill).toBe(originalStyle.fill);
          expect(result.style.fillOpacity).toBe(originalStyle.fillOpacity);
          expect(result.style.strokeOpacity).toBe(originalStyle.strokeOpacity);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("node clipboard → connector: stroke, strokeWidth, strokeDasharray, fillOpacity→opacity transfer", () => {
    fc.assert(
      fc.property(
        arbitraryNodeClipboard(),
        arbitraryTargetConnector({ idSuffix: "p4b" }),
        (clipboard, targetConnector) => {
          const engine = createTestEngine();
          engine.documentStore.addConnector(targetConnector);

          pasteStyleTo(engine, { nodeIds: [], connectorIds: [targetConnector.id] }, clipboard);

          const doc = engine.documentStore.getDocument();
          const result = doc.connectors.find((c) => c.id === targetConnector.id)!;

          // Transferred fields
          expect(result.style.stroke).toBe(clipboard.shapeStyle!.stroke);
          expect(result.style.strokeWidth).toBe(clipboard.shapeStyle!.strokeWidth);
          expect(result.style.strokeDasharray).toBe(clipboard.shapeStyle!.strokeDasharray);
          expect(result.style.opacity).toBe(clipboard.shapeStyle!.fillOpacity);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 5: Multi-selection paste applies per-element-kind rules
// ---------------------------------------------------------------------------

describe("Property 5: Multi-selection paste applies per-element-kind rules", () => {
  /**
   * **Validates: Requirements 4.1, 4.2, 5.1, 5.2**
   */

  it("node clipboard applies full style to nodes and cross-kind to connectors", () => {
    fc.assert(
      fc.property(
        arbitraryNodeClipboard(),
        arbitraryTargetNode({ type: "rectangle", idSuffix: "p5n" }),
        arbitraryTargetConnector({ idSuffix: "p5c" }),
        (clipboard, targetNode, targetConnector) => {
          const engine = createTestEngine();
          engine.documentStore.addNode(targetNode);
          engine.documentStore.addConnector(targetConnector);
          createdNodeIds.push(String(targetNode.id));

          pasteStyleTo(
            engine,
            { nodeIds: [targetNode.id], connectorIds: [targetConnector.id] },
            clipboard,
          );

          const doc = engine.documentStore.getDocument();

          // Node receives full shapeStyle (same-kind)
          const resultNode = doc.nodes.find((n) => n.id === targetNode.id)!;
          expect(resultNode.style).toEqual(clipboard.shapeStyle);

          // Connector receives cross-kind mapped attributes
          const resultConnector = doc.connectors.find((c) => c.id === targetConnector.id)!;
          expect(resultConnector.style.stroke).toBe(clipboard.shapeStyle!.stroke);
          expect(resultConnector.style.strokeWidth).toBe(clipboard.shapeStyle!.strokeWidth);
          expect(resultConnector.style.strokeDasharray).toBe(clipboard.shapeStyle!.strokeDasharray);
          expect(resultConnector.style.opacity).toBe(clipboard.shapeStyle!.fillOpacity);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("connector clipboard applies full style to connectors and cross-kind to nodes", () => {
    fc.assert(
      fc.property(
        arbitraryConnectorClipboard(),
        arbitraryTargetNode({ type: "rectangle", idSuffix: "p5n2" }),
        arbitraryTargetConnector({ idSuffix: "p5c2" }),
        (clipboard, targetNode, targetConnector) => {
          const engine = createTestEngine();
          engine.documentStore.addNode(targetNode);
          engine.documentStore.addConnector(targetConnector);
          createdNodeIds.push(String(targetNode.id));

          const originalNodeStyle = { ...targetNode.style };

          pasteStyleTo(
            engine,
            { nodeIds: [targetNode.id], connectorIds: [targetConnector.id] },
            clipboard,
          );

          const doc = engine.documentStore.getDocument();

          // Connector receives full connectorStyle (same-kind)
          const resultConnector = doc.connectors.find((c) => c.id === targetConnector.id)!;
          expect(resultConnector.style).toEqual(clipboard.connectorStyle);

          // Node receives cross-kind mapped stroke attributes
          const resultNode = doc.nodes.find((n) => n.id === targetNode.id)!;
          expect(resultNode.style.stroke).toBe(clipboard.connectorStyle!.stroke);
          expect(resultNode.style.strokeWidth).toBe(clipboard.connectorStyle!.strokeWidth);
          expect(resultNode.style.strokeDasharray).toBe(clipboard.connectorStyle!.strokeDasharray);
          // fill, fillOpacity, strokeOpacity unchanged
          expect(resultNode.style.fill).toBe(originalNodeStyle.fill);
          expect(resultNode.style.fillOpacity).toBe(originalNodeStyle.fillOpacity);
          expect(resultNode.style.strokeOpacity).toBe(originalNodeStyle.strokeOpacity);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("mixed selection: each element receives correct per-kind rules independently", () => {
    fc.assert(
      fc.property(
        arbitraryStyleClipboard(),
        arbitraryTargetNode({ type: "rectangle", idSuffix: "p5m1" }),
        arbitraryTargetNode({ type: "circle", idSuffix: "p5m2" }),
        arbitraryTargetConnector({ idSuffix: "p5m3" }),
        (clipboard, nodeWithRadius, nodeWithoutRadius, connector) => {
          const engine = createTestEngine();
          engine.documentStore.addNode(nodeWithRadius);
          engine.documentStore.addNode(nodeWithoutRadius);
          engine.documentStore.addConnector(connector);
          createdNodeIds.push(String(nodeWithRadius.id), String(nodeWithoutRadius.id));

          const originalNode1Style = { ...nodeWithRadius.style };
          const originalNode2Style = { ...nodeWithoutRadius.style };

          pasteStyleTo(
            engine,
            {
              nodeIds: [nodeWithRadius.id, nodeWithoutRadius.id],
              connectorIds: [connector.id],
            },
            clipboard,
          );

          const doc = engine.documentStore.getDocument();
          const rNode1 = doc.nodes.find((n) => n.id === nodeWithRadius.id)!;
          const rNode2 = doc.nodes.find((n) => n.id === nodeWithoutRadius.id)!;
          const rConn = doc.connectors.find((c) => c.id === connector.id)!;

          if (clipboard.sourceKind === "node") {
            // Same-kind for nodes
            expect(rNode1.style).toEqual(clipboard.shapeStyle);
            expect(rNode2.style).toEqual(clipboard.shapeStyle);
            // Cross-kind for connector
            expect(rConn.style.stroke).toBe(clipboard.shapeStyle!.stroke);
            expect(rConn.style.strokeWidth).toBe(clipboard.shapeStyle!.strokeWidth);
            expect(rConn.style.strokeDasharray).toBe(clipboard.shapeStyle!.strokeDasharray);
          } else {
            // Cross-kind for nodes
            expect(rNode1.style.stroke).toBe(clipboard.connectorStyle!.stroke);
            expect(rNode1.style.strokeWidth).toBe(clipboard.connectorStyle!.strokeWidth);
            expect(rNode1.style.strokeDasharray).toBe(clipboard.connectorStyle!.strokeDasharray);
            expect(rNode1.style.fill).toBe(originalNode1Style.fill);

            expect(rNode2.style.stroke).toBe(clipboard.connectorStyle!.stroke);
            expect(rNode2.style.strokeWidth).toBe(clipboard.connectorStyle!.strokeWidth);
            expect(rNode2.style.strokeDasharray).toBe(clipboard.connectorStyle!.strokeDasharray);
            expect(rNode2.style.fill).toBe(originalNode2Style.fill);

            // Same-kind for connector
            expect(rConn.style).toEqual(clipboard.connectorStyle);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
