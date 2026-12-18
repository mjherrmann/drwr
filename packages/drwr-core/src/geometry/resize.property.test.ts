import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { createNodeRecord } from "../store";
import { asNodeId } from "../types";
import {
  buildResizeStartSnapshot,
  computeResizePreview,
  mapLocalToWorldWithPose,
  type ResizeHandleId,
} from "./resize";
import { rotatePoint } from "./rotation";
import { scalePoint } from "./transform";

const TOLERANCE = 1e-6;
const HANDLES: readonly ResizeHandleId[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

function testNode(
  bounds: { x: number; y: number; width: number; height: number },
  rotation = 0,
) {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "rectangle",
    bounds,
    rotation,
  });
}

function poseFromTargetScale(
  snapshot: ReturnType<typeof buildResizeStartSnapshot>,
  scaleX: number,
  scaleY: number,
) {
  const pivot = { x: snapshot.bounds.width / 2, y: snapshot.bounds.height / 2 };
  const scaledAnchor = scalePoint(snapshot.anchorLocal, pivot, scaleX, scaleY);
  const rotatedAnchor = rotatePoint(scaledAnchor, pivot, snapshot.rotation);
  return {
    scaleX,
    scaleY,
    boundsX: snapshot.anchorWorld.x - rotatedAnchor.x,
    boundsY: snapshot.anchorWorld.y - rotatedAnchor.y,
  };
}

function cursorForPose(
  snapshot: ReturnType<typeof buildResizeStartSnapshot>,
  pose: ReturnType<typeof poseFromTargetScale>,
) {
  return mapLocalToWorldWithPose(snapshot.handleLocal, snapshot, pose);
}

describe("Property 5: Cursor tracks on multi-move drags", () => {
  it("sequential computeResizePreview calls track cursor within tolerance", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...HANDLES),
        finite(20, 200),
        finite(20, 200),
        finite(0.5, 2),
        finite(0.5, 2),
        finite(0.5, 2),
        finite(0.5, 2),
        (handleId, width, height, scaleX1, scaleY1, scaleX2, scaleY2) => {
          const snapshot = buildResizeStartSnapshot(
            testNode({ x: 50, y: 40, width, height }),
            handleId,
          );
          const cursor1 = cursorForPose(snapshot, poseFromTargetScale(snapshot, scaleX1, scaleY1));
          computeResizePreview(snapshot, cursor1);
          const cursor2 = cursorForPose(snapshot, poseFromTargetScale(snapshot, scaleX2, scaleY2));
          const pose = computeResizePreview(snapshot, cursor2);
          const handleWorld = mapLocalToWorldWithPose(snapshot.handleLocal, snapshot, pose);
          expect(Math.hypot(handleWorld.x - cursor2.x, handleWorld.y - cursor2.y)).toBeLessThan(
            TOLERANCE,
          );
        },
      ),
    );
  });
});

describe("Property 6: Opposite side anchored", () => {
  it("anchor world position is unchanged for edge and corner handles", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...HANDLES),
        finite(20, 200),
        finite(20, 200),
        fc.integer({ min: 0, max: 359 }),
        finite(-150, 150),
        finite(-150, 150),
        (handleId, width, height, rotation, cx, cy) => {
          const snapshot = buildResizeStartSnapshot(
            testNode({ x: 50, y: 40, width, height }, rotation),
            handleId,
          );
          const pose = computeResizePreview(snapshot, { x: cx, y: cy });
          const anchorWorld = mapLocalToWorldWithPose(snapshot.anchorLocal, snapshot, pose);
          expect(anchorWorld.x).toBeCloseTo(snapshot.anchorWorld.x, 6);
          expect(anchorWorld.y).toBeCloseTo(snapshot.anchorWorld.y, 6);
        },
      ),
    );
  });
});

describe("Property 7: Base_Bounds dimensions invariant", () => {
  it("snapshot intrinsic width and height are unchanged by preview pose", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...HANDLES),
        finite(20, 200),
        finite(20, 200),
        finite(-150, 150),
        finite(-150, 150),
        (handleId, width, height, cx, cy) => {
          const snapshot = buildResizeStartSnapshot(
            testNode({ x: 50, y: 40, width, height }),
            handleId,
          );
          computeResizePreview(snapshot, { x: cx, y: cy });
          expect(snapshot.bounds.width).toBe(width);
          expect(snapshot.bounds.height).toBe(height);
        },
      ),
    );
  });
});
