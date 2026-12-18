// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  asNodeId,
  computeGroupBounds,
  createNodeRecord,
  type SelectionOverlayContext,
} from "@drwr/core";

import { createSelectionOverlayRenderer } from "./selectionOverlay";
import { RESIZE_HANDLE_SIZE } from "../tools/resizeHandleGeometry";

const SVG_NS = "http://www.w3.org/2000/svg";

function node(id: string, bounds: { x: number; y: number; width: number; height: number }) {
  return createNodeRecord({ id: asNodeId(id), type: "square", bounds });
}

function renderOverlay(selection: SelectionOverlayContext["selection"], nodes = [
  node("n1", { x: 0, y: 0, width: 80, height: 80 }),
  node("n2", { x: 200, y: 0, width: 80, height: 80 }),
]): SVGGElement {
  const worldRoot = document.createElementNS(SVG_NS, "g");
  const ctx: SelectionOverlayContext = {
    document: {
      id: "doc" as never,
      name: "t",
      version: 1,
      viewport: { panX: 0, panY: 0, zoom: 1 },
      grid: { gridUnitPx: 16, snapEnabled: true },
      nodes,
      connectors: [],
    },
    nodeRegistry: { get: () => undefined } as never,
    selection,
    marqueeRect: null,
  };
  createSelectionOverlayRenderer().renderSvg(worldRoot, ctx);
  return worldRoot;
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

  it("hides group chrome when suppressGroupChrome is set (group rotate gesture)", () => {
    const nodes = [
      node("n1", { x: 0, y: 0, width: 80, height: 80 }),
      node("n2", { x: 200, y: 0, width: 80, height: 80 }),
    ];
    const worldRoot = document.createElementNS(SVG_NS, "g");
    const ctx: SelectionOverlayContext = {
      document: {
        id: "doc" as never,
        name: "t",
        version: 1,
        viewport: { panX: 0, panY: 0, zoom: 1 },
        grid: { gridUnitPx: 16, snapEnabled: true },
        nodes,
        connectors: [],
      },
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
        id: "doc" as never,
        name: "t",
        version: 1,
        viewport: { panX: 0, panY: 0, zoom: 2 },
        grid: { gridUnitPx: 16, snapEnabled: true },
        nodes,
        connectors: [],
      },
      nodeRegistry: { get: () => undefined } as never,
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      marqueeRect: null,
    });

    const handle = worldRoot.querySelector("[data-selection-handle]")!;
    expect(Number(handle.getAttribute("r"))).toBe(RESIZE_HANDLE_SIZE / 2);
  });
});
