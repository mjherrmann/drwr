import { describe, expect, it } from "vitest";

import {
  CONNECTOR_HANDLE_HIT_MIN_PX,
  TOUCH_HIT_MIN_RADIUS_PX,
} from "../config";
import { screenSizeToWorld } from "../geometry";
import {
  groupRotationHandlePosition,
  hitGroupResizeHandle,
  hitGroupRotationHandle,
} from "../overlay/groupSelectionGeometry";
import { createNodeRecord } from "../store";
import { asNodeId } from "../types";
import { hitResizeHandle, RESIZE_HANDLE_SIZE, resizeHandlePositions } from "./resizeHandleGeometry";
import {
  hitRotationHandle,
  rotationHandlePosition,
  ROTATION_HANDLE_RADIUS,
} from "./rotationHandleGeometry";

/**
 * Property 5: Hit radii are screen-constant and ≥ documented minima.
 * World radius = screenSizeToWorld(r, zoom) with r ≥ mins.
 */
describe("touch hit targets (Property 5)", () => {
  const node = createNodeRecord({
    id: asNodeId("n1"),
    type: "square",
    bounds: { x: 0, y: 0, width: 100, height: 80 },
  });
  const groupBounds = { x: 0, y: 0, width: 100, height: 80 };

  it.each([0.5, 1, 2] as const)(
    "resize/rotation hit radius is screen-constant and ≥ min at zoom %s",
    (zoom) => {
      const resizeScreen = Math.max(RESIZE_HANDLE_SIZE, TOUCH_HIT_MIN_RADIUS_PX);
      const rotationScreen = Math.max(ROTATION_HANDLE_RADIUS, TOUCH_HIT_MIN_RADIUS_PX);
      expect(resizeScreen).toBeGreaterThanOrEqual(TOUCH_HIT_MIN_RADIUS_PX);
      expect(rotationScreen).toBeGreaterThanOrEqual(TOUCH_HIT_MIN_RADIUS_PX);

      const resizeWorld = screenSizeToWorld(resizeScreen, zoom);
      const rotationWorld = screenSizeToWorld(rotationScreen, zoom);
      expect(resizeWorld).toBeCloseTo(resizeScreen / zoom, 5);
      expect(rotationWorld).toBeCloseTo(rotationScreen / zoom, 5);

      // A point just inside the enlarged hit radius near the SE handle should hit.
      const se = resizeHandlePositions(node, zoom).find((h) => h.id === "se")!.point;
      const insideResize = {
        x: se.x + resizeWorld * 0.5,
        y: se.y + resizeWorld * 0.5,
      };
      expect(hitResizeHandle(insideResize, node, zoom)?.id).toBe("se");

      const groupSe = {
        x: groupBounds.x + groupBounds.width + resizeWorld * 0.5,
        y: groupBounds.y + groupBounds.height + resizeWorld * 0.5,
      };
      expect(hitGroupResizeHandle(groupSe, groupBounds, zoom)?.id).toBe("se");

      const nodeRot = rotationHandlePosition(node, zoom);
      const groupRot = groupRotationHandlePosition(groupBounds, zoom);
      expect(hitRotationHandle(nodeRot, node, zoom)).toBe(true);
      expect(hitGroupRotationHandle(groupRot, groupBounds, zoom)).toBe(true);
      expect(
        hitRotationHandle(
          { x: nodeRot.x + rotationWorld * 0.9, y: nodeRot.y },
          node,
          zoom,
        ),
      ).toBe(true);
    },
  );

  it("connector handle screen minima meet Requirement 7.3", () => {
    expect(CONNECTOR_HANDLE_HIT_MIN_PX).toBe(20);
    for (const zoom of [0.5, 1, 2]) {
      const world = screenSizeToWorld(CONNECTOR_HANDLE_HIT_MIN_PX, zoom);
      expect(world).toBeCloseTo(CONNECTOR_HANDLE_HIT_MIN_PX / zoom, 5);
      expect(CONNECTOR_HANDLE_HIT_MIN_PX).toBeGreaterThanOrEqual(20);
    }
  });
});
