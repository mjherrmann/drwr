import { describe, expect, it } from "vitest";

import { createNodeRecord } from "../store";
import { getTransformedCorners } from "../geometry";
import { asNodeId } from "../types";

import {
  getSelectionCorners,
  SELECTION_BOX_PADDING,
} from "./selectionGeometry";

describe("getSelectionCorners", () => {
  it("expands axis-aligned bounds by SELECTION_BOX_PADDING on every side", () => {
    const node = createNodeRecord({
      id: asNodeId("n"), type: "t",
      bounds: { x: 10, y: 20, width: 40, height: 30 },
    });
    const shape = getTransformedCorners(node);
    const selection = getSelectionCorners(node);

    expect(selection).toHaveLength(4);
    expect(selection[0]).toEqual({ x: shape[0]!.x - SELECTION_BOX_PADDING, y: shape[0]!.y - SELECTION_BOX_PADDING });
    expect(selection[1]).toEqual({ x: shape[1]!.x + SELECTION_BOX_PADDING, y: shape[1]!.y - SELECTION_BOX_PADDING });
    expect(selection[2]).toEqual({ x: shape[2]!.x + SELECTION_BOX_PADDING, y: shape[2]!.y + SELECTION_BOX_PADDING });
    expect(selection[3]).toEqual({ x: shape[3]!.x - SELECTION_BOX_PADDING, y: shape[3]!.y + SELECTION_BOX_PADDING });
  });

  it("keeps padding constant in world space under node scale", () => {
    const node = createNodeRecord({
      id: asNodeId("n"), type: "t",
      bounds: { x: 0, y: 0, width: 20, height: 20 },
      scaleX: 2,
      scaleY: 3,
    });
    const shape = getTransformedCorners(node);
    const selection = getSelectionCorners(node);

    expect(selection[0]!.x).toBeCloseTo(shape[0]!.x - SELECTION_BOX_PADDING);
    expect(selection[0]!.y).toBeCloseTo(shape[0]!.y - SELECTION_BOX_PADDING);
    expect(selection[2]!.x).toBeCloseTo(shape[2]!.x + SELECTION_BOX_PADDING);
    expect(selection[2]!.y).toBeCloseTo(shape[2]!.y + SELECTION_BOX_PADDING);
  });

  it("scales padding inversely with zoom for constant screen size", () => {
    const node = createNodeRecord({
      id: asNodeId("n"), type: "t",
      bounds: { x: 10, y: 20, width: 40, height: 30 },
    });
    const shape = getTransformedCorners(node);
    const selection = getSelectionCorners(node, 2);
    const pad = SELECTION_BOX_PADDING / 2;

    expect(selection[0]).toEqual({ x: shape[0]!.x - pad, y: shape[0]!.y - pad });
    expect(selection[2]).toEqual({ x: shape[2]!.x + pad, y: shape[2]!.y + pad });
  });

  it("keeps on-screen padding equal to SELECTION_BOX_PADDING at zoom >= 1", () => {
    const node = createNodeRecord({
      id: asNodeId("n"), type: "t",
      bounds: { x: 10, y: 20, width: 40, height: 30 },
    });
    const shape = getTransformedCorners(node);
    for (const zoom of [1, 2, 4]) {
      const selection = getSelectionCorners(node, zoom);
      const worldGap = shape[0]!.x - selection[0]!.x;
      const screenGap = worldGap * zoom;
      expect(screenGap).toBeCloseTo(SELECTION_BOX_PADDING, 5);
    }
  });

  it("reduces on-screen padding at low zoom (adaptive scaling)", () => {
    const node = createNodeRecord({
      id: asNodeId("n"), type: "t",
      bounds: { x: 10, y: 20, width: 40, height: 30 },
    });
    const shape = getTransformedCorners(node);

    // At zoom 0.5, zoomFactor floors at 0.5 → screen padding = SELECTION_BOX_PADDING * 0.5
    const sel05 = getSelectionCorners(node, 0.5);
    const worldGap05 = shape[0]!.x - sel05[0]!.x;
    const screenGap05 = worldGap05 * 0.5;
    expect(screenGap05).toBeCloseTo(SELECTION_BOX_PADDING * 0.5, 5);

    // At zoom 0.75, zoomFactor = 0.75 → screen padding = SELECTION_BOX_PADDING * 0.75
    const sel075 = getSelectionCorners(node, 0.75);
    const worldGap075 = shape[0]!.x - sel075[0]!.x;
    const screenGap075 = worldGap075 * 0.75;
    expect(screenGap075).toBeCloseTo(SELECTION_BOX_PADDING * 0.75, 5);

    // At zoom 0.25 (below floor), zoomFactor = 0.5 → screen padding = SELECTION_BOX_PADDING * 0.5
    const sel025 = getSelectionCorners(node, 0.25);
    const worldGap025 = shape[0]!.x - sel025[0]!.x;
    const screenGap025 = worldGap025 * 0.25;
    expect(screenGap025).toBeCloseTo(SELECTION_BOX_PADDING * 0.5, 5);
  });

  it("stays axis-aligned for an unrotated diamond bounds box", () => {
    const node = createNodeRecord({
      id: asNodeId("n"),
      type: "diamond",
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      rotation: 0,
    });
    const selection = getSelectionCorners(node);
    // Top edge is horizontal (same y on both top corners).
    expect(selection[0]!.y).toBeCloseTo(selection[1]!.y);
    expect(selection[0]!.x).toBeLessThan(selection[1]!.x);
  });
});
