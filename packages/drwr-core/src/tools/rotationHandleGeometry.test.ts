import { describe, expect, it } from "vitest";

import { getTransformedCorners } from "../geometry";
import { createNodeRecord } from "../store";
import { asNodeId } from "../types";

import {
  ROTATION_HANDLE_OFFSET,
  rotationHandlePosition,
  rotationHandleTopAnchor,
} from "./rotationHandleGeometry";
import { SELECTION_BOX_PADDING } from "./selectionGeometry";

describe("rotationHandleGeometry", () => {
  it("keeps stem length constant under node scale", () => {
    const node = createNodeRecord({
      id: asNodeId("n"), type: "t",
      bounds: { x: 0, y: 0, width: 40, height: 30 },
      scaleX: 3,
      scaleY: 4,
    });
    const shape = getTransformedCorners(node);
    const topMid = {
      x: (shape[0]!.x + shape[1]!.x) / 2,
      y: (shape[0]!.y + shape[1]!.y) / 2,
    };
    const anchor = rotationHandleTopAnchor(node);
    const handle = rotationHandlePosition(node);

    expect(anchor.x).toBeCloseTo(topMid.x);
    expect(anchor.y).toBeCloseTo(topMid.y - SELECTION_BOX_PADDING);
    expect(handle.x).toBeCloseTo(topMid.x);
    expect(handle.y).toBeCloseTo(topMid.y - SELECTION_BOX_PADDING - ROTATION_HANDLE_OFFSET);
  });

  it("scales stem inversely with zoom", () => {
    const node = createNodeRecord({
      id: asNodeId("n"), type: "t",
      bounds: { x: 10, y: 20, width: 40, height: 30 },
      scaleY: 2,
    });
    const shape = getTransformedCorners(node);
    const topMidY = (shape[0]!.y + shape[1]!.y) / 2;
    const handle = rotationHandlePosition(node, 2);
    const pad = SELECTION_BOX_PADDING / 2;
    const offset = ROTATION_HANDLE_OFFSET / 2;

    expect(handle.y).toBeCloseTo(topMidY - pad - offset);
  });
});
