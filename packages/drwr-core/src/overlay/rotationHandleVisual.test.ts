// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { createNodeRecord } from "../store";
import { asNodeId, type NodeRecord } from "../types";

import {
  rotationHandlePosition,
  rotationHandleTopAnchor,
} from "../tools/rotationHandleGeometry";
import {
  drawRotationHandleSvg,
  ROTATION_HANDLE_VISUAL_RADIUS,
} from "./rotationHandleVisual";

function node(overrides: Partial<NodeRecord> = {}): NodeRecord {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "rectangle",
    bounds: { x: 100, y: 100, width: 80, height: 40 },
    ...overrides,
  });
}

describe("rotationHandleVisual", () => {
  it("draws a stem, circular grip, arc, and arrowhead", () => {
    const n = node();
    const worldRoot = document.createElementNS("http://www.w3.org/2000/svg", "g");
    drawRotationHandleSvg(worldRoot, rotationHandlePosition(n), rotationHandleTopAnchor(n), 1);

    expect(worldRoot.querySelector('[data-rotation-handle="stem"]')).not.toBeNull();
    expect(worldRoot.querySelector('[data-rotation-handle="backing"]')).not.toBeNull();
    expect(worldRoot.querySelector('[data-rotation-handle="arc"]')).not.toBeNull();
    expect(worldRoot.querySelector('[data-rotation-handle="arrow"]')).not.toBeNull();
  });

  it("connects the stem from the top edge anchor to the handle grip", () => {
    const n = node({ rotation: 30 });
    const handle = rotationHandlePosition(n);
    const anchor = rotationHandleTopAnchor(n);
    const worldRoot = document.createElementNS("http://www.w3.org/2000/svg", "g");
    drawRotationHandleSvg(worldRoot, handle, anchor, 1);

    const stem = worldRoot.querySelector('[data-rotation-handle="stem"]');
    expect(stem?.getAttribute("x1")).toBe(String(anchor.x));
    expect(stem?.getAttribute("y1")).toBe(String(anchor.y));
    expect(stem?.getAttribute("x2")).toBe(String(handle.x));
    expect(stem?.getAttribute("y2")).toBe(String(handle.y));
  });

  it("uses a circle grip centered on the handle position", () => {
    const n = node({ rotation: 30 });
    const handle = rotationHandlePosition(n);
    const worldRoot = document.createElementNS("http://www.w3.org/2000/svg", "g");
    drawRotationHandleSvg(worldRoot, handle, rotationHandleTopAnchor(n), 1);

    const backing = worldRoot.querySelector('[data-rotation-handle="backing"]');
    expect(backing?.tagName.toLowerCase()).toBe("circle");
    expect(backing?.getAttribute("cx")).toBe(String(handle.x));
    expect(backing?.getAttribute("cy")).toBe(String(handle.y));
    expect(backing?.getAttribute("r")).toBe(String(ROTATION_HANDLE_VISUAL_RADIUS));
  });

  it("draws a rotate arc of at least three-quarters of a circle", () => {
    const n = node();
    const handle = rotationHandlePosition(n);
    const worldRoot = document.createElementNS("http://www.w3.org/2000/svg", "g");
    drawRotationHandleSvg(worldRoot, handle, rotationHandleTopAnchor(n), 1);

    const arc = worldRoot.querySelector('[data-rotation-handle="arc"]');
    const d = arc?.getAttribute("d") ?? "";
    // SVG arc: M x y A rx ry x-axis-rotation large-arc sweep x y
    const match = /A\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+0\s+(\d)\s+1/.exec(d);
    expect(match).not.toBeNull();
    expect(match![3]).toBe("1"); // large-arc flag — sweep > 180°
  });
});
