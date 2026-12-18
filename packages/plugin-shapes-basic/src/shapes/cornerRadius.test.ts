import { describe, expect, it } from "vitest";

import { asNodeId, createNodeRecord } from "@drwr/core";

import {
  applyCornerRadiusPayload,
  effectiveWorldCornerRadius,
  getCornerRadius,
  localAabbCornerRadii,
  maxAabbWorldCornerRadius,
} from "./cornerRadius";

describe("applyCornerRadiusPayload", () => {
  it("treats missing payload as zero radius (lazy/remote open)", () => {
    const node = createNodeRecord({
      id: asNodeId("missing-payload"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 120, height: 80 },
    });
    expect(() => applyCornerRadiusPayload(node, undefined)).not.toThrow();
    expect(getCornerRadius(node)).toBe(0);
    expect(() => applyCornerRadiusPayload(node, null)).not.toThrow();
    expect(getCornerRadius(node)).toBe(0);
  });
});

describe("cornerRadius scale compensation", () => {
  it("keeps equal local radii when scale is uniform", () => {
    const node = createNodeRecord({
      id: asNodeId("r1"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 120, height: 80 },
      scaleX: 1,
      scaleY: 1,
    });
    applyCornerRadiusPayload(node, { cornerRadius: 12 });
    expect(localAabbCornerRadii(node)).toEqual({ rx: 12, ry: 12 });
  });

  it("uses inverse scale so world corner lengths stay equal", () => {
    const node = createNodeRecord({
      id: asNodeId("r2"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 120, height: 80 },
      scaleX: 2,
      scaleY: 0.5,
    });
    applyCornerRadiusPayload(node, { cornerRadius: 10 });
    const { rx, ry } = localAabbCornerRadii(node);
    expect(rx).toBeCloseTo(5);
    expect(ry).toBeCloseTo(20);
    // World lengths along each axis match the requested radius.
    expect(rx * 2).toBeCloseTo(10);
    expect(ry * 0.5).toBeCloseTo(10);
  });

  it("clamps world radius to half the shorter visual side", () => {
    const node = createNodeRecord({
      id: asNodeId("r3"),
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 100, height: 40 },
      scaleX: 2,
      scaleY: 1,
    });
    // Visual size 200×40 → max radius 20
    expect(maxAabbWorldCornerRadius(node)).toBe(20);
    applyCornerRadiusPayload(node, { cornerRadius: 100 });
    expect(effectiveWorldCornerRadius(node)).toBe(20);
    const { rx, ry } = localAabbCornerRadii(node);
    expect(rx * 2).toBeCloseTo(20);
    expect(ry * 1).toBeCloseTo(20);
  });
});
