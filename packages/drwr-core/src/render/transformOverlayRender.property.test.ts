// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { Canvas2dSurface } from "./Canvas2dSurface";
import { SvgSurface } from "./SvgSurface";
import { createTestRectNodeType, PLATFORM_TEST_RECT_TYPE_ID } from "./testRect";
import { computeTransformOverlayRect } from "./transformOverlay";
import type { SceneRenderContext, TransformOverlayRenderContext } from "./types";
import { DefaultConnectorRegistry, DefaultNodeRegistry } from "../plugins";
import { DocumentStore, createEmptyDocument, createNodeRecord } from "../store";
import { asNodeId, type Rect } from "../types";

/** World-unit tolerance for cross-backend overlay parity (DIAGRAM_MVP_CONFIG.renderParityTolerance). */
const RENDER_PARITY_TOLERANCE = 0.5;

type Call = { op: string; args: readonly unknown[] };

function mockContext(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const record =
    (op: string) =>
    (...args: unknown[]): void => {
      calls.push({ op, args });
    };
  const ctx = {
    setTransform: record("setTransform"),
    clearRect: record("clearRect"),
    save: record("save"),
    restore: record("restore"),
    translate: record("translate"),
    rotate: record("rotate"),
    scale: record("scale"),
    fillRect: record("fillRect"),
    strokeRect: record("strokeRect"),
    setLineDash: record("setLineDash"),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

function scene(overlay?: TransformOverlayRenderContext): SceneRenderContext {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  const connectorRegistry = new DefaultConnectorRegistry();
  const store = new DocumentStore(createEmptyDocument());
  store.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: PLATFORM_TEST_RECT_TYPE_ID,
      bounds: { x: 10, y: 20, width: 40, height: 30 },
    }),
  );
  const ctx: SceneRenderContext = {
    document: store.getDocument(),
    nodeRegistry,
    connectorRegistry,
  };
  return overlay === undefined ? ctx : { ...ctx, transformOverlay: overlay };
}

const finite = (min: number, max: number): fc.Arbitrary<number> =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

/** Arbitrary node transform, from which an overlay rect is derived. */
const nodeArb = fc.record({
  x: finite(-500, 500),
  y: finite(-500, 500),
  width: finite(1, 300),
  height: finite(1, 300),
  rotation: finite(-360, 360),
  scaleX: finite(0.25, 4),
  scaleY: finite(0.25, 4),
});

function overlayRectFor(t: {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
}): Rect {
  return computeTransformOverlayRect(
    createNodeRecord({
      id: asNodeId("n1"),
      type: PLATFORM_TEST_RECT_TYPE_ID,
      bounds: { x: t.x, y: t.y, width: t.width, height: t.height },
      rotation: t.rotation,
      scaleX: t.scaleX,
      scaleY: t.scaleY,
    }),
  );
}

function svgOverlayBounds(overlay: TransformOverlayRenderContext | undefined): Rect | null {
  const container = document.createElement("div");
  const svg = new SvgSurface();
  svg.mount(container);
  svg.renderScene(scene(overlay));
  const rect = container.querySelector("[data-transform-overlay]");
  if (rect === null) return null;
  return {
    x: Number(rect.getAttribute("x")),
    y: Number(rect.getAttribute("y")),
    width: Number(rect.getAttribute("width")),
    height: Number(rect.getAttribute("height")),
  };
}

function canvasOverlayBounds(overlay: TransformOverlayRenderContext | undefined): Rect | null {
  const canvas = new Canvas2dSurface();
  canvas.resize(200, 200);
  const { ctx, calls } = mockContext();
  canvas.renderToContext(ctx, scene(overlay), null);
  const dashed = calls.some((c) => c.op === "setLineDash");
  if (!dashed) return null;
  // The transform overlay is stroked last, after any node rendering.
  const stroke = [...calls].reverse().find((c) => c.op === "strokeRect");
  if (stroke === undefined) return null;
  return {
    x: stroke.args[0] as number,
    y: stroke.args[1] as number,
    width: stroke.args[2] as number,
    height: stroke.args[3] as number,
  };
}

describe("Property 3: Overlay render gating", () => {
  it("both backends draw the overlay iff transformOverlay is defined", () => {
    fc.assert(
      fc.property(nodeArb, fc.boolean(), fc.boolean(), (t, present, snapped) => {
        const rect = overlayRectFor(t);
        const overlay = present ? { rect, snapped } : undefined;

        const svgDrawn = svgOverlayBounds(overlay) !== null;
        const canvasDrawn = canvasOverlayBounds(overlay) !== null;

        expect(svgDrawn).toBe(present);
        expect(canvasDrawn).toBe(present);
      }),
      { numRuns: 40 },
    );
  });
});

describe("Property 4: Cross-backend overlay parity", () => {
  it("both backends draw identical overlay bounds within render parity tolerance", () => {
    fc.assert(
      fc.property(nodeArb, fc.boolean(), (t, snapped) => {
        const rect = overlayRectFor(t);
        const overlay: TransformOverlayRenderContext = { rect, snapped };

        const svg = svgOverlayBounds(overlay)!;
        const canvas = canvasOverlayBounds(overlay)!;

        expect(Math.abs(svg.x - canvas.x)).toBeLessThanOrEqual(RENDER_PARITY_TOLERANCE);
        expect(Math.abs(svg.y - canvas.y)).toBeLessThanOrEqual(RENDER_PARITY_TOLERANCE);
        expect(Math.abs(svg.width - canvas.width)).toBeLessThanOrEqual(RENDER_PARITY_TOLERANCE);
        expect(Math.abs(svg.height - canvas.height)).toBeLessThanOrEqual(RENDER_PARITY_TOLERANCE);
      }),
      { numRuns: 40 },
    );
  });
});
