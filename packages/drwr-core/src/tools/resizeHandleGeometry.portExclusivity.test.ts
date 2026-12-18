import { describe, expect, it } from "vitest";

import { createNodeRecord } from "../store";
import { asNodeId } from "../types";
import {
  cornerResizeHandlePositions,
  hitResizeHandle,
  isCardinalResizeHandleId,
  resizeHandlePositions,
} from "./resizeHandleGeometry";

describe("resize handle geometry helpers", () => {
  const node = createNodeRecord({
    id: asNodeId("n1"),
    type: "square",
    bounds: { x: 0, y: 0, width: 100, height: 80 },
  });

  it("isCardinalResizeHandleId identifies edge midpoints only", () => {
    expect(isCardinalResizeHandleId("n")).toBe(true);
    expect(isCardinalResizeHandleId("se")).toBe(false);
  });

  it("cornerResizeHandlePositions omits mid-edge handles", () => {
    const corners = cornerResizeHandlePositions(node, 1);
    expect(corners).toHaveLength(4);
    expect(corners.every((h) => !isCardinalResizeHandleId(h.id))).toBe(true);
    expect(resizeHandlePositions(node, 1)).toHaveLength(8);
  });

  it("hitResizeHandle can exclude cardinals via options", () => {
    const north = resizeHandlePositions(node, 1).find((h) => h.id === "n")!;
    expect(hitResizeHandle(north.point, node, 1)?.id).toBe("n");
    expect(hitResizeHandle(north.point, node, 1, { includeCardinal: false })).toBeNull();
  });
});
