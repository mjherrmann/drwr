import { describe, expect, it } from "vitest";

import { MAX_NODE_SCALE, MIN_NODE_SCALE } from "../config";
import { createNodeRecord } from "../store";
import { asNodeId } from "../types";
import {
  buildResizeStartSnapshot,
  computeResizePreview,
  mapLocalToWorldWithPose,
} from "./resize";
import { rotatePoint } from "./rotation";
import { scalePoint } from "./transform";

const TOLERANCE = 1e-6;

function node(
  overrides: {
    readonly bounds?: { x: number; y: number; width: number; height: number };
    readonly rotation?: number;
    readonly scaleX?: number;
    readonly scaleY?: number;
  } = {},
) {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "rectangle",
    bounds: overrides.bounds ?? { x: 50, y: 40, width: 100, height: 80 },
    rotation: overrides.rotation ?? 0,
    scaleX: overrides.scaleX ?? 1,
    scaleY: overrides.scaleY ?? 1,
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

describe("computeResizePreview", () => {
  it("scales east edge and keeps west anchor fixed (unrotated)", () => {
    const snapshot = buildResizeStartSnapshot(node(), "e");
    const pose = computeResizePreview(snapshot, { x: 200, y: 80 });

    expect(pose.scaleX).toBeCloseTo(1.5, 6);
    expect(pose.scaleY).toBe(1);
    expect(pose.boundsX).toBeCloseTo(75, 6);
    expect(pose.boundsY).toBe(40);

    const handleWorld = mapLocalToWorldWithPose(snapshot.handleLocal, snapshot, pose);
    expect(handleWorld.x).toBeCloseTo(200, 6);
    expect(handleWorld.y).toBeCloseTo(80, 6);

    const anchorWorld = mapLocalToWorldWithPose(snapshot.anchorLocal, snapshot, pose);
    expect(anchorWorld.x).toBeCloseTo(snapshot.anchorWorld.x, 6);
    expect(anchorWorld.y).toBeCloseTo(snapshot.anchorWorld.y, 6);
  });

  it("scales south edge and keeps north anchor fixed (unrotated)", () => {
    const snapshot = buildResizeStartSnapshot(node(), "s");
    const pose = computeResizePreview(snapshot, { x: 100, y: 160 });

    expect(pose.scaleX).toBe(1);
    expect(pose.scaleY).toBeCloseTo(1.5, 6);
    expect(pose.boundsX).toBe(50);
    expect(pose.boundsY).toBeCloseTo(60, 6);

    const handleWorld = mapLocalToWorldWithPose(snapshot.handleLocal, snapshot, pose);
    expect(handleWorld.x).toBeCloseTo(100, 6);
    expect(handleWorld.y).toBeCloseTo(160, 6);
  });

  it("scales southeast corner non-uniformly (unrotated)", () => {
    const snapshot = buildResizeStartSnapshot(node(), "se");
    const pose = computeResizePreview(snapshot, { x: 200, y: 160 });

    expect(pose.scaleX).toBeCloseTo(1.5, 6);
    expect(pose.scaleY).toBeCloseTo(1.5, 6);

    const handleWorld = mapLocalToWorldWithPose(snapshot.handleLocal, snapshot, pose);
    expect(handleWorld.x).toBeCloseTo(200, 6);
    expect(handleWorld.y).toBeCloseTo(160, 6);

    const anchorWorld = mapLocalToWorldWithPose(snapshot.anchorLocal, snapshot, pose);
    expect(anchorWorld.x).toBeCloseTo(snapshot.anchorWorld.x, 6);
    expect(anchorWorld.y).toBeCloseTo(snapshot.anchorWorld.y, 6);
  });

  it("anchors opposite side when rotated 45° (east edge)", () => {
    const snapshot = buildResizeStartSnapshot(node({ rotation: 45 }), "e");
    const expectedPose = poseFromTargetScale(snapshot, 1.25, 1);
    const cursor = mapLocalToWorldWithPose(snapshot.handleLocal, snapshot, expectedPose);
    const pose = computeResizePreview(snapshot, cursor);

    const handleWorld = mapLocalToWorldWithPose(snapshot.handleLocal, snapshot, pose);
    expect(Math.hypot(handleWorld.x - cursor.x, handleWorld.y - cursor.y)).toBeLessThan(TOLERANCE);
    expect(pose.scaleX).toBeCloseTo(1.25, 6);

    const anchorWorld = mapLocalToWorldWithPose(snapshot.anchorLocal, snapshot, pose);
    expect(anchorWorld.x).toBeCloseTo(snapshot.anchorWorld.x, 6);
    expect(anchorWorld.y).toBeCloseTo(snapshot.anchorWorld.y, 6);
  });

  it("anchors opposite corner when rotated 45° (southeast corner)", () => {
    const snapshot = buildResizeStartSnapshot(node({ rotation: 45 }), "se");
    const expectedPose = poseFromTargetScale(snapshot, 1.2, 1.4);
    const cursor = mapLocalToWorldWithPose(snapshot.handleLocal, snapshot, expectedPose);
    const pose = computeResizePreview(snapshot, cursor);

    const handleWorld = mapLocalToWorldWithPose(snapshot.handleLocal, snapshot, pose);
    expect(Math.hypot(handleWorld.x - cursor.x, handleWorld.y - cursor.y)).toBeLessThan(TOLERANCE);

    const anchorWorld = mapLocalToWorldWithPose(snapshot.anchorLocal, snapshot, pose);
    expect(anchorWorld.x).toBeCloseTo(snapshot.anchorWorld.x, 6);
    expect(anchorWorld.y).toBeCloseTo(snapshot.anchorWorld.y, 6);
  });

  it("tracks cursor on a second sequential move from the same snapshot", () => {
    const snapshot = buildResizeStartSnapshot(node(), "e");
    computeResizePreview(snapshot, { x: 175, y: 80 });
    const pose2 = computeResizePreview(snapshot, { x: 220, y: 80 });

    const handleWorld = mapLocalToWorldWithPose(snapshot.handleLocal, snapshot, pose2);
    expect(Math.hypot(handleWorld.x - 220, handleWorld.y - 80)).toBeLessThan(TOLERANCE);
  });

  it("clamps scale when cursor is very close past the anchor", () => {
    const snapshot = buildResizeStartSnapshot(node(), "e");
    const pose = computeResizePreview(snapshot, { x: 50.5, y: 80 });
    expect(pose.scaleX).toBe(MIN_NODE_SCALE);
  });

  it("clamps scale at MAX_NODE_SCALE for extreme cursor distance", () => {
    const snapshot = buildResizeStartSnapshot(node(), "e");
    const pose = computeResizePreview(snapshot, { x: 50 + 100 * MAX_NODE_SCALE + 1, y: 80 });
    expect(pose.scaleX).toBe(MAX_NODE_SCALE);
  });

  it("leaves intrinsic bounds width and height unchanged in the snapshot", () => {
    const snapshot = buildResizeStartSnapshot(node(), "se");
    const pose = computeResizePreview(snapshot, { x: 220, y: 180 });
    expect(snapshot.bounds.width).toBe(100);
    expect(snapshot.bounds.height).toBe(80);
    expect(pose.boundsX).not.toBe(snapshot.bounds.x);
  });

  it("treats degenerate template span as ratio 1 on the affected axis", () => {
    const thin = node({ bounds: { x: 0, y: 0, width: 0.0001, height: 80 } });
    const snapshot = buildResizeStartSnapshot(thin, "e");
    const pose = computeResizePreview(snapshot, { x: 500, y: 40 });
    expect(pose.scaleX).toBe(snapshot.scaleX);
  });

  it("locks aspect ratio on corner resize when requested", () => {
    const snapshot = buildResizeStartSnapshot(node(), "se");
    // Unconstrained would be scaleX=1.5, scaleY=2.0 — lock picks uniform.
    const pose = computeResizePreview(snapshot, { x: 200, y: 200 }, { lockAspectRatio: true });

    expect(pose.scaleX / snapshot.scaleX).toBeCloseTo(pose.scaleY / snapshot.scaleY, 6);
    expect(pose.scaleX).toBeCloseTo(pose.scaleY, 6);

    const anchorWorld = mapLocalToWorldWithPose(snapshot.anchorLocal, snapshot, pose);
    expect(anchorWorld.x).toBeCloseTo(snapshot.anchorWorld.x, 6);
    expect(anchorWorld.y).toBeCloseTo(snapshot.anchorWorld.y, 6);
  });

  it("locks aspect ratio on edge resize by scaling the other axis", () => {
    const snapshot = buildResizeStartSnapshot(node(), "e");
    const pose = computeResizePreview(snapshot, { x: 200, y: 80 }, { lockAspectRatio: true });

    expect(pose.scaleX).toBeCloseTo(1.5, 6);
    expect(pose.scaleY).toBeCloseTo(1.5, 6);
    expect(pose.scaleX / snapshot.scaleX).toBeCloseTo(pose.scaleY / snapshot.scaleY, 6);
  });

  it("preserves a non-uniform start aspect when locking", () => {
    const skewed = node({ scaleX: 2, scaleY: 1 });
    const snapshot = buildResizeStartSnapshot(skewed, "se");
    const pose = computeResizePreview(snapshot, { x: 300, y: 200 }, { lockAspectRatio: true });

    expect(pose.scaleX / pose.scaleY).toBeCloseTo(snapshot.scaleX / snapshot.scaleY, 6);
  });
});
