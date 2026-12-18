import { describe, expect, it } from "vitest";

import {
  arrowHeadShape,
  arrowHeadStrokeOverhang,
  arrowHeadSvgPath,
  drawArrowHeadCanvas,
  insetArrowTip,
} from "./arrowHead";
import type { Point } from "../types";

function unit(v: Point): Point {
  const len = Math.hypot(v.x, v.y);
  return { x: v.x / len, y: v.y / len };
}

describe("arrowHeadStrokeOverhang", () => {
  it("is zero when there is no stroke or no head", () => {
    expect(arrowHeadStrokeOverhang("triangle", 0)).toBe(0);
    expect(arrowHeadStrokeOverhang("none", 2)).toBe(0);
  });

  it("uses half stroke for round-joined heads and circles", () => {
    expect(arrowHeadStrokeOverhang("circle", 4)).toBe(2);
    expect(arrowHeadStrokeOverhang("triangle", 2)).toBe(1);
    expect(arrowHeadStrokeOverhang("diamond", 2)).toBe(1);
  });
});

describe("insetArrowTip", () => {
  it("pulls the tip back along the travel direction", () => {
    expect(insetArrowTip({ x: 100, y: 0 }, { x: 1, y: 0 }, 5)).toEqual({ x: 95, y: 0 });
    expect(insetArrowTip({ x: 100, y: 0 }, { x: 1, y: 0 }, 0)).toEqual({ x: 100, y: 0 });
  });
});

describe("arrowHeadShape", () => {
  it("returns an empty polygon for none or non-positive size", () => {
    expect(
      arrowHeadShape({ kind: "none", tip: { x: 0, y: 0 }, direction: { x: 1, y: 0 }, size: 10 }).polygon,
    ).toHaveLength(0);
    expect(
      arrowHeadShape({ kind: "triangle", tip: { x: 0, y: 0 }, direction: { x: 1, y: 0 }, size: 0 })
        .polygon,
    ).toHaveLength(0);
  });

  it("builds a triangle whose first vertex is the tip and stays aligned to direction", () => {
    const shape = arrowHeadShape({
      kind: "triangle",
      tip: { x: 100, y: 0 },
      direction: { x: 1, y: 0 },
      size: 10,
    });
    expect(shape.polygon).toHaveLength(3);
    expect(shape.polygon[0]).toEqual({ x: 100, y: 0 });
    const base = shape.polygon[1]!;
    const base2 = shape.polygon[2]!;
    expect((base.x + base2.x) / 2).toBeCloseTo(90);
    expect((base.y + base2.y) / 2).toBeCloseTo(0);
  });

  it("keeps the tip aligned to a rotated (diagonal) direction (Property 7)", () => {
    const dir = unit({ x: 1, y: 1 });
    const shape = arrowHeadShape({ kind: "triangle", tip: { x: 0, y: 0 }, direction: dir, size: 10 });
    const base = shape.polygon[1]!;
    const base2 = shape.polygon[2]!;
    const mid = { x: (base.x + base2.x) / 2, y: (base.y + base2.y) / 2 };
    const backDir = unit({ x: shape.polygon[0]!.x - mid.x, y: shape.polygon[0]!.y - mid.y });
    expect(backDir.x).toBeCloseTo(dir.x);
    expect(backDir.y).toBeCloseTo(dir.y);
  });

  it("builds a four-vertex diamond", () => {
    const shape = arrowHeadShape({
      kind: "diamond",
      tip: { x: 100, y: 0 },
      direction: { x: 1, y: 0 },
      size: 10,
    });
    expect(shape.polygon).toHaveLength(4);
    expect(shape.polygon[0]).toEqual({ x: 100, y: 0 });
  });

  it("builds a circle centered a radius behind the tip", () => {
    const shape = arrowHeadShape({
      kind: "circle",
      tip: { x: 100, y: 0 },
      direction: { x: 1, y: 0 },
      size: 10,
    });
    expect(shape.polygon).toHaveLength(0);
    expect(shape.circle).toEqual({ center: { x: 95, y: 0 }, radius: 5 });
  });
});

describe("arrowHeadSvgPath", () => {
  it("closes a polygon path and returns empty for circles/none", () => {
    const triangle = arrowHeadShape({
      kind: "triangle",
      tip: { x: 0, y: 0 },
      direction: { x: 1, y: 0 },
      size: 10,
    });
    const d = arrowHeadSvgPath(triangle);
    expect(d.startsWith("M ")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);

    const circle = arrowHeadShape({
      kind: "circle",
      tip: { x: 0, y: 0 },
      direction: { x: 1, y: 0 },
      size: 10,
    });
    expect(arrowHeadSvgPath(circle)).toBe("");
  });
});

describe("drawArrowHeadCanvas", () => {
  it("fills a polygon head via path ops", () => {
    const ops: string[] = [];
    const ctx = {
      beginPath: () => ops.push("beginPath"),
      moveTo: () => ops.push("moveTo"),
      lineTo: () => ops.push("lineTo"),
      closePath: () => ops.push("closePath"),
      arc: () => ops.push("arc"),
      fill: () => ops.push("fill"),
      stroke: () => ops.push("stroke"),
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
      lineJoin: "",
      setLineDash: () => {},
    } as unknown as CanvasRenderingContext2D;

    drawArrowHeadCanvas(
      ctx,
      arrowHeadShape({ kind: "triangle", tip: { x: 0, y: 0 }, direction: { x: 1, y: 0 }, size: 10 }),
      "#000",
      2,
    );
    expect(ops).toContain("fill");
    expect(ops).toContain("stroke");
    expect(ops).toContain("closePath");

    ops.length = 0;
    drawArrowHeadCanvas(
      ctx,
      arrowHeadShape({ kind: "circle", tip: { x: 0, y: 0 }, direction: { x: 1, y: 0 }, size: 10 }),
      "#000",
      2,
    );
    expect(ops).toContain("arc");
    expect(ops).toContain("fill");
    expect(ops).toContain("stroke");
  });
});
