// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { asGroupId, asNodeId, computeGroupBounds, createNodeRecord, type SelectionOverlayContext } from "../index";

import { createSelectionOverlayRenderer } from "./selectionOverlay";
import { RESIZE_HANDLE_SIZE } from "../tools/resizeHandleGeometry";

const SVG_NS = "http://www.w3.org/2000/svg";

function node(id: string, bounds: { x: number; y: number; width: number; height: number }) {
  return createNodeRecord({ id: asNodeId(id), type: "square", bounds });
}

function overlayDocument(
  nodes: ReturnType<typeof node>[],
  groups: SelectionOverlayContext["document"]["groups"] = [],
): SelectionOverlayContext["document"] {
  return {
    id: "doc" as never,
    name: "t",
    version: 1,
    viewport: { panX: 0, panY: 0, zoom: 1 },
    grid: { gridUnitPx: 16, snapEnabled: true },
    nodes,
    connectors: [],
    groups,
  };
}

function renderOverlay(
  selection: SelectionOverlayContext["selection"],
  nodes = [
    node("n1", { x: 0, y: 0, width: 80, height: 80 }),
    node("n2", { x: 200, y: 0, width: 80, height: 80 }),
  ],
  groups: SelectionOverlayContext["document"]["groups"] = [],
): SVGGElement {
  const worldRoot = document.createElementNS(SVG_NS, "g");
  const ctx: SelectionOverlayContext = {
    document: overlayDocument(nodes, groups),
    nodeRegistry: { get: () => undefined } as never,
    selection,
    marqueeRect: null,
  };
  createSelectionOverlayRenderer().renderSvg(worldRoot, ctx);
  return worldRoot;
}

function renderOverlayCanvas(
  selection: SelectionOverlayContext["selection"],
  nodes = [
    node("n1", { x: 0, y: 0, width: 80, height: 80 }),
    node("n2", { x: 200, y: 0, width: 80, height: 80 }),
  ],
  groups: SelectionOverlayContext["document"]["groups"] = [],
): { strokeRectCalls: number; strokeCalls: number } {
  let strokeRectCalls = 0;
  let strokeCalls = 0;
  const canvasCtx = {
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    arc() {},
    fill() {},
    save() {},
    restore() {},
    stroke() {
      strokeCalls += 1;
    },
    strokeRect() {
      strokeRectCalls += 1;
    },
    set strokeStyle(_v: string) {},
    set fillStyle(_v: string) {},
    set lineWidth(_v: number) {},
  } as unknown as CanvasRenderingContext2D;

  createSelectionOverlayRenderer().renderCanvas2d(canvasCtx, {
    document: overlayDocument(nodes, groups),
    nodeRegistry: { get: () => undefined } as never,
    selection,
    marqueeRect: null,
  });
  return { strokeRectCalls, strokeCalls };
}

describe("createSelectionOverlayRenderer", () => {
  it("draws per-node handles for a single-node selection", () => {
    const root = renderOverlay({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] }, [
      node("n1", { x: 0, y: 0, width: 80, height: 80 }),
    ]);

    expect(root.querySelectorAll("[data-selection-box]")).toHaveLength(1);
    expect(root.querySelectorAll("[data-selection-handle]")).toHaveLength(8);
    expect(root.querySelector('[data-rotation-handle="backing"]')).not.toBeNull();
    expect(root.querySelector("[data-selection-group-box]")).toBeNull();
  });

  it("hides rotation handle when any selected node has supportsRotation false", () => {
    const worldRoot = document.createElementNS(SVG_NS, "g");
    const frameNode = createNodeRecord({
      id: asNodeId("f1"),
      type: "frame",
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    });
    const ctx: SelectionOverlayContext = {
      document: overlayDocument([frameNode]),
      nodeRegistry: {
        get: (typeId: string) =>
          typeId === "frame" ? ({ supportsRotation: false } as never) : undefined,
      } as never,
      selection: { nodeIds: [asNodeId("f1")], connectorIds: [], groupIds: [] },
      marqueeRect: null,
    };
    createSelectionOverlayRenderer().renderSvg(worldRoot, ctx);
    expect(worldRoot.querySelectorAll("[data-selection-handle]")).toHaveLength(8);
    expect(worldRoot.querySelector('[data-rotation-handle="backing"]')).toBeNull();
  });

  it("hides group rotation handle when multi-select includes a non-rotatable node", () => {
    const worldRoot = document.createElementNS(SVG_NS, "g");
    const nodes = [
      createNodeRecord({
        id: asNodeId("f1"),
        type: "frame",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 100, y: 0, width: 40, height: 40 },
      }),
    ];
    const ctx: SelectionOverlayContext = {
      document: overlayDocument(nodes),
      nodeRegistry: {
        get: (typeId: string) =>
          typeId === "frame" ? ({ supportsRotation: false } as never) : undefined,
      } as never,
      selection: {
        nodeIds: [asNodeId("f1"), asNodeId("n1")],
        connectorIds: [],
        groupIds: [],
      },
      marqueeRect: null,
    };
    createSelectionOverlayRenderer().renderSvg(worldRoot, ctx);
    expect(worldRoot.querySelector("[data-selection-group-box]")).not.toBeNull();
    expect(worldRoot.querySelector('[data-rotation-handle="backing"]')).toBeNull();
  });

  it("draws per-node outlines and group chrome for multi-node selection", () => {
    const nodes = [
      node("n1", { x: 0, y: 0, width: 80, height: 80 }),
      node("n2", { x: 200, y: 0, width: 80, height: 80 }),
    ];
    const root = renderOverlay({ nodeIds: [asNodeId("n1"), asNodeId("n2")], connectorIds: [], groupIds: [] }, nodes);

    expect(root.querySelectorAll("[data-selection-box]")).toHaveLength(2);
    expect(root.querySelector("[data-selection-group-box]")).not.toBeNull();

    const groupRect = root.querySelector("[data-selection-group-box]")!;
    const expected = computeGroupBounds(nodes);
    expect(groupRect.getAttribute("x")).toBe(String(expected.x));
    expect(groupRect.getAttribute("y")).toBe(String(expected.y));
    expect(groupRect.getAttribute("width")).toBe(String(expected.width));
    expect(groupRect.getAttribute("height")).toBe(String(expected.height));

    // 8 group resize handles + per-node polygons only (no per-node handles)
    expect(root.querySelectorAll("[data-selection-handle]")).toHaveLength(8);
    expect(root.querySelector('[data-rotation-handle="backing"]')).not.toBeNull();
  });

  it("draws unit chrome for a selected group via resolveSelectionLeafNodes", () => {
    const nodes = [
      node("n1", { x: 0, y: 0, width: 80, height: 80 }),
      node("n2", { x: 200, y: 0, width: 80, height: 80 }),
    ];
    const groups = [
      {
        id: asGroupId("g1"),
        memberRefs: [
          { kind: "node" as const, id: asNodeId("n1") },
          { kind: "node" as const, id: asNodeId("n2") },
        ],
      },
    ];
    const root = renderOverlay(
      { nodeIds: [], connectorIds: [], groupIds: [asGroupId("g1")] },
      nodes,
      groups,
    );

    // Persistent group: one shared selection square — no per-member outlines.
    expect(root.querySelectorAll("[data-selection-box]")).toHaveLength(0);
    expect(root.querySelector("[data-selection-group-box]")).not.toBeNull();
    const groupRect = root.querySelector("[data-selection-group-box]")!;
    const expected = computeGroupBounds(nodes);
    expect(groupRect.getAttribute("x")).toBe(String(expected.x));
    expect(groupRect.getAttribute("width")).toBe(String(expected.width));
    expect(root.querySelectorAll("[data-selection-handle]")).toHaveLength(8);
  });

  it("draws unit chrome on canvas2d for a selected group", () => {
    const nodes = [
      node("n1", { x: 0, y: 0, width: 80, height: 80 }),
      node("n2", { x: 200, y: 0, width: 80, height: 80 }),
    ];
    const groups = [
      {
        id: asGroupId("g1"),
        memberRefs: [
          { kind: "node" as const, id: asNodeId("n1") },
          { kind: "node" as const, id: asNodeId("n2") },
        ],
      },
    ];
    const { strokeRectCalls, strokeCalls } = renderOverlayCanvas(
      { nodeIds: [], connectorIds: [], groupIds: [asGroupId("g1")] },
      nodes,
      groups,
    );
    // Shared group box only (no per-leaf polygon strokes).
    expect(strokeRectCalls).toBe(1);
    expect(strokeCalls).toBeGreaterThanOrEqual(8);
  });

  it("hides group chrome when suppressGroupChrome is set (group rotate gesture)", () => {
    const nodes = [
      node("n1", { x: 0, y: 0, width: 80, height: 80 }),
      node("n2", { x: 200, y: 0, width: 80, height: 80 }),
    ];
    const worldRoot = document.createElementNS(SVG_NS, "g");
    const ctx: SelectionOverlayContext = {
      document: overlayDocument(nodes),
      nodeRegistry: { get: () => undefined } as never,
      selection: { nodeIds: [asNodeId("n1"), asNodeId("n2")], connectorIds: [], groupIds: [] },
      marqueeRect: null,
      suppressGroupChrome: true,
    };
    createSelectionOverlayRenderer().renderSvg(worldRoot, ctx);

    expect(worldRoot.querySelectorAll("[data-selection-box]")).toHaveLength(2);
    expect(worldRoot.querySelector("[data-selection-group-box]")).toBeNull();
    expect(worldRoot.querySelectorAll("[data-selection-handle]")).toHaveLength(0);
    expect(worldRoot.querySelector('[data-rotation-handle="backing"]')).toBeNull();
  });

  it("scales handle radius inversely with zoom for constant screen size", () => {
    const nodes = [node("n1", { x: 0, y: 0, width: 80, height: 80 })];
    const worldRoot = document.createElementNS(SVG_NS, "g");
    createSelectionOverlayRenderer().renderSvg(worldRoot, {
      document: {
        ...overlayDocument(nodes),
        viewport: { panX: 0, panY: 0, zoom: 2 },
      },
      nodeRegistry: { get: () => undefined } as never,
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      marqueeRect: null,
    });

    const handle = worldRoot.querySelector("[data-selection-handle]")!;
    expect(Number(handle.getAttribute("r"))).toBe(RESIZE_HANDLE_SIZE / 2);
  });

  it("keeps selection stroke width screen-constant via non-scaling-stroke", () => {
    const nodes = [node("n1", { x: 0, y: 0, width: 80, height: 80 })];
    function strokeAtZoom(zoom: number): { width: string | null; vectorEffect: string | null } {
      const worldRoot = document.createElementNS(SVG_NS, "g");
      createSelectionOverlayRenderer().renderSvg(worldRoot, {
        document: {
          ...overlayDocument(nodes),
          viewport: { panX: 0, panY: 0, zoom },
        },
        nodeRegistry: { get: () => undefined } as never,
        selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
        marqueeRect: null,
      });
      const box = worldRoot.querySelector("[data-selection-box]")!;
      return {
        width: box.getAttribute("stroke-width"),
        vectorEffect: box.getAttribute("vector-effect"),
      };
    }

    const at1 = strokeAtZoom(1);
    const at2 = strokeAtZoom(2);
    expect(at1.width).toBe(at2.width);
    expect(at1.vectorEffect).toBe("non-scaling-stroke");
    expect(at2.vectorEffect).toBe("non-scaling-stroke");
  });
});
