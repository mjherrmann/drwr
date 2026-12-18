import { describe, expect, it } from "vitest";

import {
  groupResizeHandlePositions,
  groupRotationHandlePosition,
  groupRotationHandleTopAnchor,
  hitGroupResizeHandle,
} from "./groupSelectionGeometry";

describe("groupSelectionGeometry", () => {
  const groupBounds = { x: 10, y: 20, width: 100, height: 60 };

  it("places eight resize handles on group bounds corners and edges", () => {
    const handles = groupResizeHandlePositions(groupBounds);
    expect(handles).toHaveLength(8);
    expect(handles.map((h) => h.id).sort()).toEqual(
      ["e", "n", "ne", "nw", "s", "se", "sw", "w"].sort(),
    );
    expect(handles.find((h) => h.id === "nw")?.point).toEqual({ x: 10, y: 20 });
    expect(handles.find((h) => h.id === "se")?.point).toEqual({ x: 110, y: 80 });
  });

  it("places rotation handle above the top edge center", () => {
    expect(groupRotationHandleTopAnchor(groupBounds)).toEqual({ x: 60, y: 20 });
    expect(groupRotationHandlePosition(groupBounds).y).toBeLessThan(groupBounds.y);
    expect(groupRotationHandlePosition(groupBounds).x).toBe(60);
  });

  it("hit-tests group resize handles", () => {
    const se = groupResizeHandlePositions(groupBounds).find((h) => h.id === "se")!;
    expect(hitGroupResizeHandle(se.point, groupBounds)?.id).toBe("se");
    // Far outside touch-min hit radius (≥ 24 screen px).
    expect(hitGroupResizeHandle({ x: -50, y: -50 }, groupBounds)).toBeNull();
  });
});
