/**
 * Unit tests for FormatPaintDragTool.
 *
 * - marquee set during drag, cleared on pointer-up
 * - paste applied to all hit elements on pointer-up
 * - no-op when clipboard empty (toast shown)
 * - single undo reverts multi-element paste
 *
 * **Validates: Requirements 5.1, 8.1, 8.2**
 */

import { describe, it, expect, vi } from "vitest";
import {
  DiagramEngine,
  DefaultNodeRegistry,
  PluginHost,
  TOOL_CATEGORIES,
  asNodeId,
  type ToolContext,
  type Point,
  type Rect,
  type NodeRecord,
  type DiagramDocument,
  type NodeTypeDefinition,
} from "@drwr/core";
import { createFormatPaintDragTool } from "../formatPaintDragTool";
import type { ClipboardHolder } from "../contextMenu";
import type { StyleClipboard } from "../types";

// ---------------------------------------------------------------------------
// Test infrastructure
// ---------------------------------------------------------------------------

const NODE_TRIAD = {
  svg: { drawLocal: () => {} },
  canvas2d: { drawLocal: () => {} },
  json: { serialize: () => ({}), deserialize: () => ({}) },
};

function createRectangleNodeDef(): NodeTypeDefinition {
  return {
    typeId: "rectangle",
    createDefault: () => ({
      id: asNodeId("default"),
      type: "rectangle",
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
  nodeRegistry.register(createRectangleNodeDef());

  const pluginHost = new PluginHost({
    nodeRegistry,
    registerBuiltinTools: false,
  });

  return new DiagramEngine({ pluginHost });
}

function createMockToolContext(engine: DiagramEngine): ToolContext {
  return {
    engine,
    screenToWorld: (screen: Point) => screen,
    worldToScreen: (world: Point) => world,
    hitTest: () => null,
    hitTestRect: (_rect: Rect, doc: DiagramDocument) => ({
      nodeIds: doc.nodes.map((n) => n.id),
      connectorIds: doc.connectors.map((c) => c.id),
    }),
    pointerScreenPoint: (event) => ({
      x: (event as PointerEvent).clientX,
      y: (event as PointerEvent).clientY,
    }),
    viewportBounds: () => ({ x: 0, y: 0, width: 1000, height: 800 }),
  };
}

function mockPointerEvent(
  x: number,
  y: number,
  opts: { button?: number; pointerId?: number } = {},
): PointerEvent {
  return {
    button: opts.button ?? 0,
    pointerId: opts.pointerId ?? 1,
    clientX: x,
    clientY: y,
  } as unknown as PointerEvent;
}

function makeNode(id: string): NodeRecord {
  return {
    id: asNodeId(id),
    type: "rectangle",
    bounds: { x: 10, y: 10, width: 80, height: 80 },
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex: 0,
    style: { fill: "#ffffff", stroke: "#000000", strokeWidth: 1, strokeDasharray: "solid", fillOpacity: 1, strokeOpacity: 1 },
    label: { text: "hello" },
  };
}

const TEST_CLIPBOARD: StyleClipboard = {
  sourceKind: "node",
  shapeStyle: {
    fill: "#ff0000",
    stroke: "#00ff00",
    strokeWidth: 3,
    strokeDasharray: "dashed",
    fillOpacity: 0.8,
    strokeOpacity: 0.9,
  },
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("FormatPaintDragTool", () => {
  it("marquee set during drag, cleared on pointer-up", () => {
    const engine = createTestEngine();
    const holder: ClipboardHolder = { current: TEST_CLIPBOARD };
    const tool = createFormatPaintDragTool(holder);
    const ctx = createMockToolContext(engine);

    tool.activate!(ctx);
    tool.onPointerDown!(mockPointerEvent(10, 10), ctx);
    tool.onPointerMove!(mockPointerEvent(100, 100), ctx);

    // Marquee should be set during drag
    expect(engine.getMarqueeRect()).not.toBeNull();

    tool.onPointerUp!(mockPointerEvent(100, 100), ctx);

    // Marquee cleared after pointer-up
    expect(engine.getMarqueeRect()).toBeNull();
  });

  it("paste applied to all hit elements on pointer-up", () => {
    const engine = createTestEngine();
    engine.documentStore.addNode(makeNode("n1"));
    engine.documentStore.addNode(makeNode("n2"));

    const holder: ClipboardHolder = { current: TEST_CLIPBOARD };
    const tool = createFormatPaintDragTool(holder);
    const ctx = createMockToolContext(engine);

    tool.activate!(ctx);
    tool.onPointerDown!(mockPointerEvent(0, 0), ctx);
    tool.onPointerMove!(mockPointerEvent(200, 200), ctx);
    tool.onPointerUp!(mockPointerEvent(200, 200), ctx);

    const doc = engine.documentStore.getDocument();
    const n1 = doc.nodes.find((n) => n.id === asNodeId("n1"))!;
    const n2 = doc.nodes.find((n) => n.id === asNodeId("n2"))!;

    expect(n1.style).toEqual(TEST_CLIPBOARD.shapeStyle);
    expect(n2.style).toEqual(TEST_CLIPBOARD.shapeStyle);
  });

  it("no-op when clipboard empty (toast shown)", () => {
    const engine = createTestEngine();
    engine.documentStore.addNode(makeNode("n1"));

    const showToast = vi.fn();
    const holder: ClipboardHolder = { current: null };
    const tool = createFormatPaintDragTool(holder, showToast);
    const ctx = createMockToolContext(engine);

    tool.activate!(ctx);
    tool.onPointerDown!(mockPointerEvent(0, 0), ctx);
    tool.onPointerMove!(mockPointerEvent(100, 100), ctx);
    tool.onPointerUp!(mockPointerEvent(100, 100), ctx);

    // Toast shown
    expect(showToast).toHaveBeenCalledWith("Copy a style first");

    // Node style unchanged
    const doc = engine.documentStore.getDocument();
    const n1 = doc.nodes.find((n) => n.id === asNodeId("n1"))!;
    expect(n1.style.fill).toBe("#ffffff");
  });

  it("single undo reverts multi-element paste", () => {
    const engine = createTestEngine();
    const node1 = makeNode("n1");
    const node2 = makeNode("n2");
    engine.documentStore.addNode(node1);
    engine.documentStore.addNode(node2);

    const originalStyle = { ...node1.style };

    const holder: ClipboardHolder = { current: TEST_CLIPBOARD };
    const tool = createFormatPaintDragTool(holder);
    const ctx = createMockToolContext(engine);

    tool.activate!(ctx);
    tool.onPointerDown!(mockPointerEvent(0, 0), ctx);
    tool.onPointerMove!(mockPointerEvent(200, 200), ctx);
    tool.onPointerUp!(mockPointerEvent(200, 200), ctx);

    // Styles changed
    const docAfterPaste = engine.documentStore.getDocument();
    expect(docAfterPaste.nodes.find((n) => n.id === asNodeId("n1"))!.style).toEqual(TEST_CLIPBOARD.shapeStyle);
    expect(docAfterPaste.nodes.find((n) => n.id === asNodeId("n2"))!.style).toEqual(TEST_CLIPBOARD.shapeStyle);

    // Single undo reverts both
    engine.undo();

    const docAfterUndo = engine.documentStore.getDocument();
    expect(docAfterUndo.nodes.find((n) => n.id === asNodeId("n1"))!.style).toEqual(originalStyle);
    expect(docAfterUndo.nodes.find((n) => n.id === asNodeId("n2"))!.style).toEqual(originalStyle);
  });
});
