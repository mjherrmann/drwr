import { describe, expect, it } from "vitest";

import type { Point } from "@drwr/core";

import { bezierPath } from "./bezier";
import { resolveConnectorTangents } from "./tangents";
import {
  connectorRecord,
  makeDocument,
  makeNodeRegistry,
  routingContext,
  squareNode,
} from "../testUtils";

function subtract(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

function cross(a: Point, b: Point): number {
  return a.x * b.y - a.y * b.x;
}

function dot(a: Point, b: Point): number {
  return a.x * b.x + a.y * b.y;
}

function buildContext(rotation: number) {
  const registry = makeNodeRegistry();
  const source = squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }, { rotation });
  const target = squareNode("n2", { x: 300, y: 0, width: 80, height: 80 });
  const connector = connectorRecord(
    { nodeId: source.id, portId: "east" },
    { nodeId: target.id, portId: "west" },
    "bezier",
  );
  const doc = makeDocument([source, target], [connector]);
  return { ctx: routingContext(doc, registry, connector), connector };
}

describe("bezier routing", () => {
  it("produces one cubic segment for an unwaypointed connector", () => {
    const { ctx } = buildContext(0);
    const path = bezierPath(ctx);
    expect(path.kind).toBe("bezier");
    expect(path.segments).toHaveLength(1);
    expect(path.svgPath.startsWith("M")).toBe(true);
    expect(path.svgPath).toContain("C");
  });

  it("path endpoints match the resolved port world positions", () => {
    const { ctx } = buildContext(0);
    const path = bezierPath(ctx);
    const seg = path.segments![0]!;
    expect(seg.p0).toEqual(ctx.sourcePoint);
    expect(seg.p1).toEqual(ctx.targetPoint);
    expect(path.points[0]).toEqual(ctx.sourcePoint);
    expect(path.points[path.points.length - 1]).toEqual(ctx.targetPoint);
  });

  it("control handles align with port tangents at 0°", () => {
    const { ctx } = buildContext(0);
    const tangents = resolveConnectorTangents(ctx);
    const seg = bezierPath(ctx).segments![0]!;

    const handle0 = subtract(seg.c1, seg.p0);
    expect(Math.abs(cross(handle0, tangents.source))).toBeLessThan(1e-6);
    expect(dot(handle0, tangents.source)).toBeGreaterThan(0);

    const handle1 = subtract(seg.c2, seg.p1);
    expect(Math.abs(cross(handle1, tangents.target))).toBeLessThan(1e-6);
    expect(dot(handle1, tangents.target)).toBeGreaterThan(0);
  });

  it("endpoint tangents rotate with the source node (90°)", () => {
    const straight = resolveConnectorTangents(buildContext(0).ctx).source;
    const rotated = resolveConnectorTangents(buildContext(90).ctx).source;

    // East port normal is (1,0) unrotated; rotating the node 90° must reorient it.
    expect(Math.abs(cross(straight, rotated))).toBeGreaterThan(0.5);

    // The control handle at the source follows the rotated tangent.
    const { ctx } = buildContext(90);
    const seg = bezierPath(ctx).segments![0]!;
    const handle0 = subtract(seg.c1, seg.p0);
    expect(Math.abs(cross(handle0, rotated))).toBeLessThan(1e-6);
    expect(dot(handle0, rotated)).toBeGreaterThan(0);
  });
});
