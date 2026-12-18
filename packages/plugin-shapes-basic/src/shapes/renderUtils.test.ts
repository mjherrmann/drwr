// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { createNodeRecord, asNodeId } from "@drwr/core";

import { applySvgShapeStyle, strokeAndFillPath, SVG_NS } from "./renderUtils";

const STROKE_WIDTH = 2;

function nodeWithOpacity(fillOpacity: number, strokeOpacity: number) {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "square",
    bounds: { x: 0, y: 0, width: 80, height: 60 },
    style: {
      fill: "#ff0000",
      stroke: "#0000ff",
      strokeWidth: 2,
      strokeDasharray: "solid",
      fillOpacity,
      strokeOpacity,
    },
  });
}

describe("applySvgShapeStyle", () => {
  it("emits fill-opacity and stroke-opacity without a group opacity attribute", () => {
    const doc = document.implementation.createDocument(SVG_NS, "svg", null);
    const rect = doc.createElementNS(SVG_NS, "rect");
    applySvgShapeStyle(rect, nodeWithOpacity(0.4, 0.7), STROKE_WIDTH);

    expect(rect.getAttribute("fill-opacity")).toBe("0.4");
    expect(rect.getAttribute("stroke-opacity")).toBe("0.7");
    expect(rect.hasAttribute("opacity")).toBe(false);
    expect(rect.getAttribute("vector-effect")).toBe("non-scaling-stroke");
    expect(rect.getAttribute("stroke-width")).toBe(String(STROKE_WIDTH));
  });

  it("maps dashed and dotted tokens to SVG stroke-dasharray patterns", () => {
    const doc = document.implementation.createDocument(SVG_NS, "svg", null);
    const dashed = doc.createElementNS(SVG_NS, "rect");
    applySvgShapeStyle(
      dashed,
      createNodeRecord({
        id: asNodeId("n-dash"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 60 },
        style: {
          fill: "#fff",
          stroke: "#000",
          strokeWidth: 2,
          strokeDasharray: "dashed",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
      }),
      STROKE_WIDTH,
    );
    expect(dashed.getAttribute("stroke-dasharray")).toBe("6 4");

    const dotted = doc.createElementNS(SVG_NS, "rect");
    applySvgShapeStyle(
      dotted,
      createNodeRecord({
        id: asNodeId("n-dot"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 60 },
        style: {
          fill: "#fff",
          stroke: "#000",
          strokeWidth: 2,
          strokeDasharray: "dotted",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
      }),
      STROKE_WIDTH,
    );
    expect(dotted.getAttribute("stroke-dasharray")).toBe("1.5 3.5");

    const solid = doc.createElementNS(SVG_NS, "rect");
    applySvgShapeStyle(solid, nodeWithOpacity(1, 1), STROKE_WIDTH);
    expect(solid.hasAttribute("stroke-dasharray")).toBe(false);
  });

  it("supports fully transparent fill or stroke passes", () => {
    const doc = document.implementation.createDocument(SVG_NS, "svg", null);
    const noFill = doc.createElementNS(SVG_NS, "rect");
    applySvgShapeStyle(noFill, nodeWithOpacity(0, 1), STROKE_WIDTH);
    expect(noFill.getAttribute("fill-opacity")).toBe("0");
    expect(noFill.getAttribute("stroke-opacity")).toBe("1");

    const noStroke = doc.createElementNS(SVG_NS, "rect");
    applySvgShapeStyle(noStroke, nodeWithOpacity(1, 0), STROKE_WIDTH);
    expect(noStroke.getAttribute("fill-opacity")).toBe("1");
    expect(noStroke.getAttribute("stroke-opacity")).toBe("0");
  });
});

describe("strokeAndFillPath", () => {
  it("uses distinct globalAlpha on fill vs stroke passes", () => {
    const alphas: number[] = [];
    const ctx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
      globalAlpha: 1,
      save: () => {},
      restore: () => {},
      translate: () => {},
      scale: () => {},
      setLineDash: () => {},
      fill: () => {
        alphas.push(ctx.globalAlpha);
      },
      stroke: () => {
        alphas.push(ctx.globalAlpha);
      },
    } as unknown as CanvasRenderingContext2D;

    strokeAndFillPath(ctx, nodeWithOpacity(0.35, 0.65), STROKE_WIDTH, () => {});

    expect(alphas).toEqual([0.35, 0.65]);
    expect(ctx.globalAlpha).toBe(1);
  });

  it("strokes with world-space dash and undoes node scale", () => {
    const ops: string[] = [];
    const dashes: number[][] = [];
    const ctx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
      globalAlpha: 1,
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      translate: (x: number, y: number) => ops.push(`translate:${x},${y}`),
      scale: (x: number, y: number) => ops.push(`scale:${x},${y}`),
      setLineDash: (pattern: number[]) => {
        dashes.push([...pattern]);
      },
      fill: () => ops.push("fill"),
      stroke: () => ops.push("stroke"),
    } as unknown as CanvasRenderingContext2D;

    const node = createNodeRecord({
      id: asNodeId("n-dash-scale"),
      type: "square",
      bounds: { x: 0, y: 0, width: 80, height: 60 },
      scaleX: 2,
      scaleY: 0.5,
      style: {
        fill: "#fff",
        stroke: "#000",
        strokeWidth: 2,
        strokeDasharray: "dashed",
        fillOpacity: 1,
        strokeOpacity: 1,
      },
    });

    strokeAndFillPath(ctx, node, STROKE_WIDTH, () => {});

    expect(ops).toContain("scale:0.5,2");
    expect(dashes[dashes.length - 1]).toEqual([6, 4]);
    expect(ctx.lineWidth).toBe(STROKE_WIDTH);
  });

  it("makes fill or stroke fully transparent when opacity is zero", () => {
    const alphas: number[] = [];
    const ctx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
      globalAlpha: 1,
      save: () => {},
      restore: () => {},
      translate: () => {},
      scale: () => {},
      setLineDash: () => {},
      fill: () => {
        alphas.push(ctx.globalAlpha);
      },
      stroke: () => {
        alphas.push(ctx.globalAlpha);
      },
    } as unknown as CanvasRenderingContext2D;

    strokeAndFillPath(ctx, nodeWithOpacity(0, 0.5), STROKE_WIDTH, () => {});
    expect(alphas[0]).toBe(0);

    alphas.length = 0;
    strokeAndFillPath(ctx, nodeWithOpacity(0.5, 0), STROKE_WIDTH, () => {});
    expect(alphas[1]).toBe(0);
  });
});

describe("Property 4: Dual-backend opacity independence", () => {
  it("SVG attributes and canvas alphas stay independent when fill ≠ stroke opacity", () => {
    const fillOpacity = 0.25;
    const strokeOpacity = 0.75;
    const node = nodeWithOpacity(fillOpacity, strokeOpacity);

    const doc = document.implementation.createDocument(SVG_NS, "svg", null);
    const rect = doc.createElementNS(SVG_NS, "rect");
    applySvgShapeStyle(rect, node, STROKE_WIDTH);
    expect(rect.getAttribute("fill-opacity")).toBe(String(fillOpacity));
    expect(rect.getAttribute("stroke-opacity")).toBe(String(strokeOpacity));

    const alphas: number[] = [];
    const ctx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
      globalAlpha: 1,
      save: () => {},
      restore: () => {},
      translate: () => {},
      scale: () => {},
      setLineDash: () => {},
      fill: () => {
        alphas.push(ctx.globalAlpha);
      },
      stroke: () => {
        alphas.push(ctx.globalAlpha);
      },
    } as unknown as CanvasRenderingContext2D;
    strokeAndFillPath(ctx, node, STROKE_WIDTH, () => {});
    expect(alphas[0]).toBe(fillOpacity);
    expect(alphas[1]).toBe(strokeOpacity);
    expect(alphas[0]).not.toBe(alphas[1]);
  });
});
