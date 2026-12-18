import { describe, expect, it } from "vitest";

import { asNodeId, createNodeRecord, getTransformedCorners } from "@drwr/core";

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
});
