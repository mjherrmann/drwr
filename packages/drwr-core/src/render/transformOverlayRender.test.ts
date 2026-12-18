// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { Canvas2dSurface } from "./Canvas2dSurface";
import { SvgSurface } from "./SvgSurface";
import { createTestRectNodeType, PLATFORM_TEST_RECT_TYPE_ID } from "./testRect";
import { computeTransformOverlayRect, SNAP_GUIDE_STYLE } from "./transformOverlay";
import type { SceneRenderContext, TransformOverlayRenderContext } from "./types";
import type { SelectionOverlayContext, SelectionOverlayRenderer } from "../plugins";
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
    beginPath: record("beginPath"),
    moveTo: record("moveTo"),
    lineTo: record("lineTo"),
    stroke: record("stroke"),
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
      rotation: 30,
    }),
  );
  const ctx: SceneRenderContext = {
    document: store.getDocument(),
    nodeRegistry,
    connectorRegistry,
  };
  return overlay === undefined ? ctx : { ...ctx, transformOverlay: overlay };
}

function overlayRect(): Rect {
  const node = createNodeRecord({
    id: asNodeId("n1"),
    type: PLATFORM_TEST_RECT_TYPE_ID,
    bounds: { x: 10, y: 20, width: 40, height: 30 },
    rotation: 30,
  });
  return computeTransformOverlayRect(node);
}

describe("Transform overlay render gating — SvgSurface", () => {
  it("draws the overlay rect only when transformOverlay is defined", () => {
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);

    surface.renderScene(scene());
    expect(container.querySelector("[data-transform-overlay]")).toBeNull();

    surface.renderScene(scene({ rect: overlayRect(), snapped: false }));
    expect(container.querySelector("[data-transform-overlay]")).not.toBeNull();

    surface.renderScene(scene());
    expect(container.querySelector("[data-transform-overlay]")).toBeNull();
  });

  it("draws a placement ghost when placementGhost is defined", () => {
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);

    const ghost = createNodeRecord({
      id: asNodeId("ghost"),
      type: PLATFORM_TEST_RECT_TYPE_ID,
      bounds: { x: 50, y: 60, width: 40, height: 30 },
    });
    surface.renderScene({ ...scene(), placementGhost: ghost });
    expect(container.querySelector("[data-placement-ghost]")).not.toBeNull();
    expect(container.querySelector("[data-transform-overlay]")).toBeNull();
  });

  it("draws the selection overlay above the transform overlay", () => {
    const selectionOverlay: SelectionOverlayRenderer = {
      renderSvg(worldRoot, _ctx: SelectionOverlayContext): void {
        const marker = worldRoot.ownerDocument.createElementNS(
          "http://www.w3.org/2000/svg",
          "rect",
        );
        marker.setAttribute("data-selection-box", "true");
        worldRoot.appendChild(marker);
      },
      renderCanvas2d(): void {},
    };

    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);
    surface.renderScene({
      ...scene({ rect: overlayRect(), snapped: false }),
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      selectionOverlays: [selectionOverlay],
    });

    const worldRoot = container.querySelector("[data-world-root]")!;
    const children = [...worldRoot.children];
    const selectionIndex = children.findIndex((el) => el.getAttribute("data-selection-box") !== null);
    const transformIndex = children.findIndex(
      (el) => el.getAttribute("data-transform-overlay") !== null,
    );
    expect(selectionIndex).toBeGreaterThan(transformIndex);
  });
});

describe("Transform overlay render gating — Canvas2dSurface", () => {
  it("strokes the overlay rect only when transformOverlay is defined", () => {
    const surface = new Canvas2dSurface();
    surface.resize(200, 200);

    const without = mockContext();
    surface.renderToContext(without.ctx, scene(), null);
    expect(without.calls.some((c) => c.op === "setLineDash")).toBe(false);

    const withOverlay = mockContext();
    surface.renderToContext(withOverlay.ctx, scene({ rect: overlayRect(), snapped: true }), null);
    expect(withOverlay.calls.some((c) => c.op === "setLineDash")).toBe(true);
    expect(withOverlay.calls.some((c) => c.op === "strokeRect")).toBe(true);
  });
});

describe("Transform overlay cross-backend parity", () => {
  it("both backends draw the overlay bounds within render parity tolerance", () => {
    const rect = overlayRect();

    const container = document.createElement("div");
    const svg = new SvgSurface();
    svg.mount(container);
    svg.renderScene(scene({ rect, snapped: false }));
    const svgRect = container.querySelector("[data-transform-overlay]")!;
    const svgBounds = {
      x: Number(svgRect.getAttribute("x")),
      y: Number(svgRect.getAttribute("y")),
      width: Number(svgRect.getAttribute("width")),
      height: Number(svgRect.getAttribute("height")),
    };

    const canvas = new Canvas2dSurface();
    canvas.resize(200, 200);
    const { ctx, calls } = mockContext();
    canvas.renderToContext(ctx, scene({ rect, snapped: false }), null);
    // The transform overlay is stroked last, after any node rendering.
    const stroke = [...calls].reverse().find((c) => c.op === "strokeRect")!;
    const canvasBounds = {
      x: stroke.args[0] as number,
      y: stroke.args[1] as number,
      width: stroke.args[2] as number,
      height: stroke.args[3] as number,
    };

    expect(Math.abs(svgBounds.x - canvasBounds.x)).toBeLessThanOrEqual(RENDER_PARITY_TOLERANCE);
    expect(Math.abs(svgBounds.y - canvasBounds.y)).toBeLessThanOrEqual(RENDER_PARITY_TOLERANCE);
    expect(Math.abs(svgBounds.width - canvasBounds.width)).toBeLessThanOrEqual(
      RENDER_PARITY_TOLERANCE,
    );
    expect(Math.abs(svgBounds.height - canvasBounds.height)).toBeLessThanOrEqual(
      RENDER_PARITY_TOLERANCE,
    );
  });
});

const GRID_BOUNDS = { x: -100, y: -50, width: 400, height: 300 };

function gridContext() {
  return {
    displayGridUnitPx: 16,
    baseGridUnitPx: 16,
    visibleWorldBounds: GRID_BOUNDS,
  };
}

describe("Snap guide render gating — SvgSurface", () => {
  it("draws guide lines only when snapGuides is set with guides", () => {
    const container = document.createElement("div");
    const surface = new SvgSurface();
    surface.mount(container);
    surface.renderGrid(gridContext());

    surface.renderScene(scene());
    expect(container.querySelectorAll("[data-snap-guide]")).toHaveLength(0);

    surface.renderScene({
      ...scene(),
      snapGuides: {
        guides: [
          { kind: "grid", axis: "x", position: 64 },
          { kind: "center", axis: "y", position: 120 },
        ],
      },
    });
    const lines = container.querySelectorAll("[data-snap-guide]");
    expect(lines).toHaveLength(2);
    expect(lines[0]!.getAttribute("data-snap-guide-kind")).toBe("grid");
    expect(lines[0]!.getAttribute("x1")).toBe("64");
    expect(lines[0]!.getAttribute("y1")).toBe(String(GRID_BOUNDS.y));
    expect(lines[0]!.getAttribute("y2")).toBe(String(GRID_BOUNDS.y + GRID_BOUNDS.height));
    expect(lines[0]!.getAttribute("stroke-dasharray")).toBeTruthy();
    expect(lines[0]!.getAttribute("stroke")).toBe(SNAP_GUIDE_STYLE.stroke);
    expect(lines[1]!.getAttribute("data-snap-guide-axis")).toBe("y");
    expect(lines[1]!.getAttribute("y1")).toBe("120");
    expect(lines[1]!.getAttribute("stroke-dasharray")).toBe(
      lines[0]!.getAttribute("stroke-dasharray"),
    );

    surface.renderScene(scene());
    expect(container.querySelectorAll("[data-snap-guide]")).toHaveLength(0);
  });
});

describe("Snap guide render gating — Canvas2dSurface", () => {
  it("strokes guide segments only when snapGuides is set", () => {
    const surface = new Canvas2dSurface();
    surface.resize(200, 200);
    // Positions chosen off the 16px grid so they cannot collide with grid strokes.
    const guideX = 67;
    const guideY = 113;
    const guides = {
      guides: [
        { kind: "grid" as const, axis: "x" as const, position: guideX },
        { kind: "center" as const, axis: "y" as const, position: guideY },
      ],
    };

    const without = mockContext();
    surface.renderToContext(without.ctx, scene(), gridContext());
    const movesWithoutGuides = without.calls.filter(
      (c) =>
        c.op === "moveTo" &&
        (c.args[0] === guideX || c.args[1] === guideY),
    );
    expect(movesWithoutGuides).toHaveLength(0);

    const withGuides = mockContext();
    surface.renderToContext(withGuides.ctx, { ...scene(), snapGuides: guides }, gridContext());
    const moves = withGuides.calls.filter((c) => c.op === "moveTo");
    const lines = withGuides.calls.filter((c) => c.op === "lineTo");
    expect(moves.some((c) => c.args[0] === guideX)).toBe(true);
    expect(moves.some((c) => c.args[1] === guideY)).toBe(true);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(withGuides.calls.some((c) => c.op === "setLineDash")).toBe(true);
  });
});

describe("Property 6: Snap guide backend parity", () => {
  it("both backends draw the same guide positions and kinds within tolerance", () => {
    const guides = {
      guides: [
        { kind: "grid" as const, axis: "x" as const, position: 48.25 },
        { kind: "center" as const, axis: "y" as const, position: 91.5 },
      ],
    };

    const container = document.createElement("div");
    const svg = new SvgSurface();
    svg.mount(container);
    svg.renderGrid(gridContext());
    svg.renderScene({ ...scene(), snapGuides: guides });
    const svgLines = [...container.querySelectorAll("[data-snap-guide]")];
    expect(svgLines).toHaveLength(2);

    const canvas = new Canvas2dSurface();
    canvas.resize(200, 200);
    const { ctx, calls } = mockContext();
    canvas.renderToContext(ctx, { ...scene(), snapGuides: guides }, gridContext());
    const moveCalls = calls.filter((c) => c.op === "moveTo");

    for (let i = 0; i < guides.guides.length; i++) {
      const guide = guides.guides[i]!;
      const svgLine = svgLines[i]!;
      expect(svgLine.getAttribute("data-snap-guide-kind")).toBe(guide.kind);
      expect(svgLine.getAttribute("data-snap-guide-axis")).toBe(guide.axis);
      if (guide.axis === "x") {
        const svgX = Number(svgLine.getAttribute("x1"));
        const canvasMove = moveCalls.find((c) => Math.abs((c.args[0] as number) - guide.position) <= RENDER_PARITY_TOLERANCE);
        expect(canvasMove).toBeDefined();
        expect(Math.abs(svgX - guide.position)).toBeLessThanOrEqual(RENDER_PARITY_TOLERANCE);
      } else {
        const svgY = Number(svgLine.getAttribute("y1"));
        const canvasMove = moveCalls.find((c) => Math.abs((c.args[1] as number) - guide.position) <= RENDER_PARITY_TOLERANCE);
        expect(canvasMove).toBeDefined();
        expect(Math.abs(svgY - guide.position)).toBeLessThanOrEqual(RENDER_PARITY_TOLERANCE);
      }
    }
  });
});

describe("Property 1: Backends draw zero guide strokes when snapGuides absent", () => {
  it("SVG and Canvas2d omit guide strokes when snapGuides is unset", () => {
    const container = document.createElement("div");
    const svg = new SvgSurface();
    svg.mount(container);
    svg.renderGrid(gridContext());
    svg.renderScene(scene());
    expect(container.querySelectorAll("[data-snap-guide]")).toHaveLength(0);

    const canvas = new Canvas2dSurface();
    canvas.resize(200, 200);
    const guideX = 67;
    const guideY = 113;
    const { ctx, calls } = mockContext();
    canvas.renderToContext(ctx, scene(), gridContext());
    const guideMoves = calls.filter(
      (c) =>
        c.op === "moveTo" &&
        (c.args[0] === guideX || c.args[1] === guideY),
    );
    expect(guideMoves).toHaveLength(0);
  });
});
