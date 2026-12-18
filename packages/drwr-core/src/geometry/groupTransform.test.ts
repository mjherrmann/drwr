import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { createNodeRecord } from "../store";
import { asNodeId } from "../types";
import {
  buildGroupResizeStartSnapshot,
  buildGroupRotateStartSnapshot,
  captureNodePoseSnapshots,
  computeGroupMovePreview,
  computeGroupResizePreview,
  computeGroupRotatePreview,
  computeGroupRotatePreviewWithDelta,
} from "./groupTransform";
import { computeResizePreview, mapLocalToWorldWithPose } from "./resize";
import { normalizeAngle } from "./rotation";
import { mapLocalToWorld } from "./transform";

const SQUARE = "basic.square";

function node(
  id: string,
  bounds: { x: number; y: number; width: number; height: number },
  rotation = 0,
  scaleX = 1,
  scaleY = 1,
) {
  return createNodeRecord({
    id: asNodeId(id),
    type: SQUARE,
    bounds,
    rotation,
    scaleX,
    scaleY,
  });
}

describe("captureNodePoseSnapshots", () => {
  it("records world origin per node", () => {
    const n = node("a", { x: 10, y: 20, width: 40, height: 30 }, 15);
    const [snap] = captureNodePoseSnapshots([n]);
    expect(snap!.originWorld).toEqual(mapLocalToWorld({ x: 0, y: 0 }, n));
  });
});

describe("computeGroupMovePreview", () => {
  it("applies a uniform delta to every node", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 20, height: 20 }),
      node("b", { x: 50, y: 10, width: 30, height: 30 }),
    ];
    const snapshots = captureNodePoseSnapshots(nodes);
    const preview = computeGroupMovePreview(snapshots, { x: 12, y: -4 });
    expect(preview.deltas.get(asNodeId("a"))).toEqual({ x: 12, y: -4 });
    expect(preview.deltas.get(asNodeId("b"))).toEqual({ x: 12, y: -4 });
  });
});

describe("computeGroupResizePreview", () => {
  it("scales two axis-aligned nodes about the opposite anchor", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 40, height: 40 }),
      node("b", { x: 60, y: 0, width: 40, height: 40 }),
    ];
    const groupBounds = { x: -12, y: -12, width: 124, height: 64 };
    const snapshot = buildGroupResizeStartSnapshot(groupBounds, "e", nodes);
    const eastHandle = { x: groupBounds.x + groupBounds.width, y: groupBounds.y + groupBounds.height / 2 };
    const preview = computeGroupResizePreview(snapshot, { x: eastHandle.x + 40, y: eastHandle.y });
    const poseA = preview.get(asNodeId("a"))!;
    const poseB = preview.get(asNodeId("b"))!;
    expect(poseA.scaleX).toBeGreaterThan(1);
    expect(poseB.scaleX).toBeGreaterThan(1);
    expect(poseA.scaleY).toBe(1);
    expect(poseB.scaleY).toBe(1);
  });

  it("handles a rotated node in the group", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 40, height: 40 }),
      node("b", { x: 80, y: 0, width: 40, height: 40 }, 45),
    ];
    const groupBounds = { x: -12, y: -12, width: 144, height: 72 };
    const snapshot = buildGroupResizeStartSnapshot(groupBounds, "se", nodes);
    const seHandle = { x: groupBounds.x + groupBounds.width, y: groupBounds.y + groupBounds.height };
    const preview = computeGroupResizePreview(snapshot, {
      x: seHandle.x + 50,
      y: seHandle.y + 40,
    });
    const rotated = preview.get(asNodeId("b"))!;
    expect(rotated.scaleX).toBeGreaterThan(1);
    expect(rotated.scaleY).toBeGreaterThan(1);
  });

  it("locks group aspect ratio when requested on an edge handle", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 40, height: 40 }),
      node("b", { x: 60, y: 0, width: 40, height: 40 }),
    ];
    const groupBounds = { x: -12, y: -12, width: 124, height: 64 };
    const snapshot = buildGroupResizeStartSnapshot(groupBounds, "e", nodes);
    const eastHandle = {
      x: groupBounds.x + groupBounds.width,
      y: groupBounds.y + groupBounds.height / 2,
    };
    const preview = computeGroupResizePreview(
      snapshot,
      { x: eastHandle.x + 40, y: eastHandle.y },
      { lockAspectRatio: true },
    );
    const poseA = preview.get(asNodeId("a"))!;
    expect(poseA.scaleX).toBeGreaterThan(1);
    expect(poseA.scaleY).toBeCloseTo(poseA.scaleX, 6);
  });
});

describe("computeGroupRotatePreview", () => {
  it("rotates all nodes by a common delta about the group center", () => {
    const nodes = [
      node("a", { x: 0, y: 0, width: 40, height: 40 }),
      node("b", { x: 60, y: 20, width: 40, height: 40 }),
    ];
    const groupBounds = { x: -12, y: -12, width: 124, height: 84 };
    const snapshot = buildGroupRotateStartSnapshot(groupBounds, nodes, { x: 50, y: -20 });
    const preview = computeGroupRotatePreviewWithDelta(snapshot, 30);
    const poseA = preview.get(asNodeId("a"))!;
    const poseB = preview.get(asNodeId("b"))!;
    expect(poseA.rotation).toBe(30);
    expect(poseB.rotation).toBe(30);
  });

  it("tracks pointer angle from start", () => {
    const nodes = [node("a", { x: 100, y: 100, width: 40, height: 40 })];
    const groupBounds = { x: 88, y: 88, width: 64, height: 64 };
    const pivot = { x: 120, y: 120 };
    const snapshot = buildGroupRotateStartSnapshot(groupBounds, nodes, { x: pivot.x, y: pivot.y - 40 });
    const preview = computeGroupRotatePreview(snapshot, { x: pivot.x + 40, y: pivot.y });
    expect(preview.get(asNodeId("a"))!.rotation).toBeCloseTo(90, 0);
  });
});

describe("Property 4: Group move uniform translation", () => {
  it("every snapshot receives the same world delta", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -200, max: 200 }),
        fc.integer({ min: -200, max: 200 }),
        fc.integer({ min: 2, max: 5 }),
        (dx, dy, count) => {
          const nodes = Array.from({ length: count }, (_, i) =>
            node(`n${i}`, { x: i * 50, y: i * 10, width: 30, height: 30 }),
          );
          const snapshots = captureNodePoseSnapshots(nodes);
          const preview = computeGroupMovePreview(snapshots, { x: dx, y: dy });
          for (const snap of snapshots) {
            expect(preview.deltas.get(snap.nodeId)).toEqual({ x: dx, y: dy });
          }
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe("Property 5: Group resize anchor stability", () => {
  it("anchor world position stays fixed across preview updates", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 20, max: 120 }),
        fc.integer({ min: 20, max: 120 }),
        (extraX, extraY) => {
          const nodes = [
            node("a", { x: 0, y: 0, width: 40, height: 40 }),
            node("b", { x: 60, y: 0, width: 40, height: 40 }),
          ];
          const groupBounds = { x: -12, y: -12, width: 124, height: 64 };
          const snapshot = buildGroupResizeStartSnapshot(groupBounds, "e", nodes);
          const eastHandle = {
            x: groupBounds.x + groupBounds.width,
            y: groupBounds.y + groupBounds.height / 2,
          };
          const pose = computeResizePreview(snapshot.resizeSnapshot, {
            x: eastHandle.x + extraX,
            y: eastHandle.y + extraY,
          });
          const anchor = mapLocalToWorldWithPose(
            snapshot.resizeSnapshot.anchorLocal,
            snapshot.resizeSnapshot,
            pose,
          );
          expect(anchor.x).toBeCloseTo(snapshot.anchorWorld.x, 5);
          expect(anchor.y).toBeCloseTo(snapshot.anchorWorld.y, 5);
        },
      ),
      { numRuns: 30 },
    );
  });
});

describe("Property 6: Group rotate common angle", () => {
  it("all nodes gain the same rotation delta", () => {
    fc.assert(
      fc.property(fc.integer({ min: -180, max: 180 }), (deltaDeg) => {
        const nodes = [
          node("a", { x: 0, y: 0, width: 40, height: 40 }, 10),
          node("b", { x: 80, y: 20, width: 40, height: 40 }, 25),
        ];
        const groupBounds = { x: -12, y: -12, width: 144, height: 84 };
        const snapshot = buildGroupRotateStartSnapshot(groupBounds, nodes, { x: 50, y: -10 });
        const preview = computeGroupRotatePreviewWithDelta(snapshot, deltaDeg);
        for (const snap of snapshot.nodeSnapshots) {
          const pose = preview.get(snap.nodeId)!;
          expect(pose.rotation).toBe(normalizeAngle(snap.rotation + deltaDeg));
        }
      }),
      { numRuns: 40 },
    );
  });
});
