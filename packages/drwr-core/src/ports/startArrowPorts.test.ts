import { describe, expect, it } from "vitest";

import { encodeOutlineEdgePortId } from "./parametricPortId";
import {
  MAX_START_ARROW_EDGE_COUNT,
  isOutlineEdgeMidpointPortId,
  isStartArrowPortId,
  outlineEdgeCountFromOffer,
  startArrowOutlineEdgeIndices,
  startArrowPortIdsFromOffer,
} from "./startArrowPorts";

describe("startArrowPorts", () => {
  it("selects every edge when count is at most MAX_START_ARROW_EDGE_COUNT", () => {
    expect(startArrowOutlineEdgeIndices(3)).toEqual([0, 1, 2]);
    expect(startArrowOutlineEdgeIndices(6)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(MAX_START_ARROW_EDGE_COUNT).toBe(6);
  });

  it("divides into four evenly spaced edges when count exceeds the max", () => {
    expect(startArrowOutlineEdgeIndices(8)).toEqual([0, 2, 4, 6]);
    expect(startArrowOutlineEdgeIndices(7)).toEqual([0, 1, 3, 5]);
    expect(startArrowOutlineEdgeIndices(12)).toEqual([0, 3, 6, 9]);
  });

  it("recognizes outline edge midpoints", () => {
    expect(isOutlineEdgeMidpointPortId(encodeOutlineEdgePortId(2, 0.5))).toBe(true);
    expect(isOutlineEdgeMidpointPortId(encodeOutlineEdgePortId(2, 0.25))).toBe(false);
    expect(isOutlineEdgeMidpointPortId("north")).toBe(false);
  });

  it("uses named cardinals when the offer has no outline-edge ports", () => {
    expect(isStartArrowPortId("north", null)).toBe(true);
    expect(isStartArrowPortId("p:o0:0.5", null)).toBe(false);
    expect(startArrowPortIdsFromOffer([{ id: "north" }, { id: "east" }]).has("north")).toBe(
      true,
    );
  });

  it("uses polygon midpoints (capped / quartered) when outline edges are present", () => {
    const triangle = [
      { id: encodeOutlineEdgePortId(0, 0.5) },
      { id: encodeOutlineEdgePortId(1, 0.5) },
      { id: encodeOutlineEdgePortId(2, 0.5) },
      { id: encodeOutlineEdgePortId(0, 0) },
    ];
    expect(outlineEdgeCountFromOffer(triangle)).toBe(3);
    const triArrows = startArrowPortIdsFromOffer(triangle);
    expect(triArrows.size).toBe(3);
    expect(triArrows.has(encodeOutlineEdgePortId(1, 0.5))).toBe(true);
    expect(isStartArrowPortId("north", 3)).toBe(false);

    const octagon = Array.from({ length: 8 }, (_, i) => ({
      id: encodeOutlineEdgePortId(i, 0.5),
    }));
    expect(outlineEdgeCountFromOffer(octagon)).toBe(8);
    const octArrows = startArrowPortIdsFromOffer(octagon);
    expect(octArrows.size).toBe(4);
    expect(octArrows.has(encodeOutlineEdgePortId(0, 0.5))).toBe(true);
    expect(octArrows.has(encodeOutlineEdgePortId(1, 0.5))).toBe(false);
    expect(octArrows.has(encodeOutlineEdgePortId(2, 0.5))).toBe(true);
  });
});
