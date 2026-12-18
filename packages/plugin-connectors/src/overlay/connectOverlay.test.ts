// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  asNodeId,
  computeEffectiveGridUnit,
  startArrowPortIdsFromOffer,
  type ConnectOverlayContext,
  type Point,
} from "@drwr/core";

import { PORT_MAGNET_RADIUS, PORT_VISIBILITY_RADIUS } from "../config";
import { makeDocument, makeNodeRegistry, sampleConnectPreview, squareNode } from "../testUtils";
import { createConnectOverlayRenderer } from "./connectOverlay";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Center of the default 80×80 n1 fixture. */
const N1_CENTER: Point = { x: 40, y: 40 };
/** North edge midpoint of n1. */
const N1_NORTH: Point = { x: 40, y: 0 };

function renderSvgOverlay(ctx: ConnectOverlayContext): SVGGElement {
  const worldRoot = document.createElementNS(SVG_NS, "g");
  createConnectOverlayRenderer().renderSvg(worldRoot, ctx);
  return worldRoot;
}

function overlayContext(
  options: {
    preview?: ConnectOverlayContext["preview"];
    hoveredNodeId?: ConnectOverlayContext["hoveredNodeId"];
    pointerWorld?: Point | null;
    selection?: ConnectOverlayContext["selection"];
  } = {},
): ConnectOverlayContext {
  const nodeRegistry = makeNodeRegistry();
  const document = makeDocument([
    squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }),
    squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }),
  ]);
  const hoveredNodeId = options.hoveredNodeId ?? null;
  return {
    document,
    nodeRegistry,
    hoveredNodeId,
    ...(options.selection === undefined ? {} : { selection: options.selection }),
    pointerWorld:
      options.pointerWorld !== undefined
        ? options.pointerWorld
        : hoveredNodeId !== null
          ? N1_CENTER
          : null,
    preview: options.preview ?? null,
  };
}

function expectedIdlePorts(
  ctx: ConnectOverlayContext,
  nodeId: ReturnType<typeof asNodeId>,
): { arrows: number; dots: number } {
  const node = ctx.document.nodes.find((n) => n.id === nodeId)!;
  const unit = computeEffectiveGridUnit(ctx.document.grid.gridUnitPx, ctx.document.viewport.zoom);
  const offer = [...ctx.nodeRegistry.getPorts(node, { effectiveGridUnit: unit })];
  const arrowIds = startArrowPortIdsFromOffer(offer);
  let arrows = 0;
  let dots = 0;
  for (const port of offer) {
    if (arrowIds.has(port.id)) arrows += 1;
    else dots += 1;
  }
  return { arrows, dots };
}

describe("createConnectOverlayRenderer", () => {
  it("scales idle start arrows with viewport zoom so on-screen size stays constant", () => {
    const zoomed = makeDocument([
      squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }),
    ]);
    const atZoom = (zoom: number): number => {
      const document = { ...zoomed, viewport: { ...zoomed.viewport, zoom } };
      const root = renderSvgOverlay({
        document,
        nodeRegistry: makeNodeRegistry(),
        hoveredNodeId: asNodeId("n1"),
        // Stay on a cardinal so world visibility radius still covers it at high zoom.
        pointerWorld: N1_NORTH,
        preview: null,
      });
      const points = root
        .querySelector("[data-connect-start-arrow] polygon")!
        .getAttribute("points")!
        .trim()
        .split(/\s+/)
        .map((pair) => {
          const [x, y] = pair.split(",").map(Number);
          return { x: x!, y: y! };
        });
      // Tip is first vertex; base mid is average of vertices 3 and 4.
      const tip = points[0]!;
      const baseMid = {
        x: (points[3]!.x + points[4]!.x) / 2,
        y: (points[3]!.y + points[4]!.y) / 2,
      };
      return Math.hypot(tip.x - baseMid.x, tip.y - baseMid.y);
    };

    const lengthAt1 = atZoom(1);
    const lengthAt2 = atZoom(2);
    const lengthAtHalf = atZoom(0.5);
    expect(lengthAt2).toBeCloseTo(lengthAt1 / 2, 5);
    expect(lengthAtHalf).toBeCloseTo(lengthAt1 * 2, 5);
  });

  it("draws four idle start arrows when the pointer is near the node center", () => {
    const ctx = overlayContext({ hoveredNodeId: asNodeId("n1"), pointerWorld: N1_CENTER });
    const root = renderSvgOverlay(ctx);
    const expected = expectedIdlePorts(ctx, asNodeId("n1"));

    expect(root.querySelectorAll("[data-connect-start-arrow]")).toHaveLength(expected.arrows);
    expect(expected.arrows).toBe(4);
    for (const el of root.querySelectorAll("[data-connect-start-arrow]")) {
      expect(el.querySelector("polygon")).not.toBeNull();
    }
  });

  it("always draws four idle start arrows on the hovered node", () => {
    const ctx = overlayContext({ hoveredNodeId: asNodeId("n1"), pointerWorld: N1_NORTH });
    const root = renderSvgOverlay(ctx);
    const expected = expectedIdlePorts(ctx, asNodeId("n1"));

    expect(root.querySelectorAll("[data-connect-start-arrow]")).toHaveLength(expected.arrows);
    expect(expected.arrows).toBe(4);
    expect(root.querySelectorAll("[data-connect-port-dot]")).toHaveLength(expected.dots);
  });

  it("draws idle dots for every non-cardinal offer port on the hovered node", () => {
    const ctx = overlayContext({ hoveredNodeId: asNodeId("n1"), pointerWorld: N1_CENTER });
    const root = renderSvgOverlay(ctx);
    const expected = expectedIdlePorts(ctx, asNodeId("n1"));

    const dots = root.querySelectorAll("[data-connect-port-dot]");
    expect(dots).toHaveLength(expected.dots);
    expect(root.querySelectorAll("[data-connect-port]")).toHaveLength(expected.arrows + expected.dots);
    for (const el of dots) {
      const circle = el.querySelector("circle");
      expect(circle).not.toBeNull();
      expect(circle!.getAttribute("fill-opacity")).toBe("0.4");
    }
  });

  it("scales idle port dots with viewport zoom", () => {
    const zoomed = makeDocument([
      squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }),
    ]);
    const radiusAt = (zoom: number): number => {
      const document = { ...zoomed, viewport: { ...zoomed.viewport, zoom } };
      const root = renderSvgOverlay({
        document,
        nodeRegistry: makeNodeRegistry(),
        hoveredNodeId: asNodeId("n1"),
        pointerWorld: N1_NORTH,
        preview: null,
      });
      return Number(root.querySelector("[data-connect-port-dot] circle")!.getAttribute("r"));
    };

    expect(radiusAt(2)).toBeCloseTo(radiusAt(1) / 2, 5);
    expect(radiusAt(0.5)).toBeCloseTo(radiusAt(1) * 2, 5);
  });

  it("insets idle start arrows so the base overlaps the shape interior", () => {
    const ctx = overlayContext({ hoveredNodeId: asNodeId("n1"), pointerWorld: N1_CENTER });
    const root = renderSvgOverlay(ctx);
    const center = N1_CENTER;

    for (const el of root.querySelectorAll("[data-connect-start-arrow]")) {
      const portX = Number(el.getAttribute("data-port-x"));
      const portY = Number(el.getAttribute("data-port-y"));
      const coords = el
        .querySelector("polygon")!
        .getAttribute("points")!
        .trim()
        .split(/\s+/)
        .map((pair) => {
          const [x, y] = pair.split(",").map(Number);
          return { x: x!, y: y! };
        });
      // Polygon order: tip, …, base left (3), base right (4), …
      const baseMid = {
        x: (coords[3]!.x + coords[4]!.x) / 2,
        y: (coords[3]!.y + coords[4]!.y) / 2,
      };
      const portDist = Math.hypot(portX - center.x, portY - center.y);
      const baseDist = Math.hypot(baseMid.x - center.x, baseMid.y - center.y);
      expect(baseDist).toBeLessThan(portDist);
    }
  });

  it("draws nothing when hoveredNodeId is null and not dragging", () => {
    const ctx = overlayContext();
    const root = renderSvgOverlay(ctx);
    expect(root.querySelectorAll("[data-connect-port]")).toHaveLength(0);
  });

  it("draws idle ports for a single selected node without hover (Touch_Port_Reveal)", () => {
    const ctx = overlayContext({
      hoveredNodeId: null,
      pointerWorld: null,
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
    });
    const root = renderSvgOverlay(ctx);
    const expected = expectedIdlePorts(ctx, asNodeId("n1"));
    expect(root.querySelectorAll("[data-connect-port-dot]")).toHaveLength(expected.dots);
    expect(root.querySelectorAll("[data-connect-port]")).toHaveLength(
      expected.arrows + expected.dots,
    );
  });

  it("hover still wins over selection for idle affordances", () => {
    const ctx = overlayContext({
      hoveredNodeId: asNodeId("n2"),
      pointerWorld: { x: 240, y: 40 },
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
    });
    const root = renderSvgOverlay(ctx);
    const expected = expectedIdlePorts(ctx, asNodeId("n2"));
    expect(root.querySelectorAll("[data-connect-port-dot]")).toHaveLength(expected.dots);
    expect(root.querySelectorAll("[data-connect-port]")).toHaveLength(
      expected.arrows + expected.dots,
    );
  });

  it("hides selection-reveal when selection is cleared or multi-node", () => {
    const selected = overlayContext({
      hoveredNodeId: null,
      pointerWorld: null,
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
    });
    expect(renderSvgOverlay(selected).querySelectorAll("[data-connect-port]").length).toBeGreaterThan(
      0,
    );

    const cleared = overlayContext({
      hoveredNodeId: null,
      pointerWorld: null,
      selection: { nodeIds: [], connectorIds: [], groupIds: [] },
    });
    expect(renderSvgOverlay(cleared).querySelectorAll("[data-connect-port]")).toHaveLength(0);

    const multi = overlayContext({
      hoveredNodeId: null,
      pointerWorld: null,
      selection: { nodeIds: [asNodeId("n1"), asNodeId("n2")], connectorIds: [], groupIds: [] },
    });
    expect(renderSvgOverlay(multi).querySelectorAll("[data-connect-port]")).toHaveLength(0);
  });

  it("draws nothing when pointerWorld is null even if hovered", () => {
    const ctx = overlayContext({
      hoveredNodeId: asNodeId("n1"),
      pointerWorld: null,
    });
    const root = renderSvgOverlay(ctx);
    expect(root.querySelectorAll("[data-connect-port]")).toHaveLength(0);
  });

  it("draws a routed connector preview and in-radius target highlights while dragging", () => {
    const ctx = overlayContext({
      preview: sampleConnectPreview({
        pointerWorld: { x: 200, y: 40 },
        nearestTarget: {
          endpoint: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "west" },
          position: { x: 200, y: 40 },
        },
      }),
    });
    const root = renderSvgOverlay(ctx);

    expect(root.querySelector("[data-connect-connector-preview]")).not.toBeNull();
    expect(root.querySelector("[data-connect-connector-preview] path")).not.toBeNull();
    const highlights = root.querySelectorAll("[data-connect-highlight]");
    expect(highlights.length).toBeGreaterThan(0);
    // Dragging never shows idle start-connection hover affordances.
    expect(root.querySelectorAll("[data-connect-port]")).toHaveLength(0);
  });

  it("does not draw start-connection hover on hovered target while dragging", () => {
    const ctx = overlayContext({
      hoveredNodeId: asNodeId("n2"),
      pointerWorld: { x: 200, y: 40 },
      preview: sampleConnectPreview({
        pointerWorld: { x: 200, y: 40 },
        nearestTarget: {
          endpoint: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "west" },
          position: { x: 200, y: 40 },
        },
      }),
    });
    const root = renderSvgOverlay(ctx);

    expect(root.querySelectorAll("[data-connect-start-arrow]")).toHaveLength(0);
    expect(root.querySelectorAll("[data-connect-port-dot]")).toHaveLength(0);
    expect(root.querySelector("[data-connect-connector-preview]")).not.toBeNull();
    expect(root.querySelectorAll("[data-connect-highlight]").length).toBeGreaterThan(0);
  });

  it("draws proximity × marks within visibility radius on non-excluded endpoints", () => {
    const ctx = overlayContext({
      preview: sampleConnectPreview({ pointerWorld: { x: 200, y: 40 } }),
    });
    const root = renderSvgOverlay(ctx);

    const proximity = root.querySelectorAll("[data-connect-proximity-port]");
    expect(proximity.length).toBeGreaterThan(0);
    for (const el of proximity) {
      expect(el.querySelectorAll("line")).toHaveLength(2);
    }
    expect(PORT_VISIBILITY_RADIUS).toBeGreaterThan(PORT_MAGNET_RADIUS);
  });

  it("highlights only off-excluded ports within magnet radius of the pointer", () => {
    const ctx = overlayContext({
      preview: sampleConnectPreview({ pointerWorld: { x: 500, y: 500 } }),
    });
    const root = renderSvgOverlay(ctx);

    expect(root.querySelectorAll("[data-connect-highlight]")).toHaveLength(0);
    expect(root.querySelector("[data-connect-connector-preview]")).not.toBeNull();
  });

  it("does not highlight buried ports under a higher shape during drag", () => {
    const nodeRegistry = makeNodeRegistry();
    const document = makeDocument([
      squareNode("bottom", { x: 0, y: 0, width: 80, height: 80 }, { zIndex: 0 }),
      // Covers bottom's east port at (80, 40).
      squareNode("top", { x: 40, y: 0, width: 80, height: 80 }, { zIndex: 1 }),
    ]);
    const overBuried: ConnectOverlayContext = {
      document,
      nodeRegistry,
      hoveredNodeId: null,
      pointerWorld: { x: 80, y: 40 },
      preview: sampleConnectPreview({
        sourceNodeId: asNodeId("bottom"),
        sourcePortId: "west",
        sourcePosition: { x: 0, y: 40 },
        pointerWorld: { x: 80, y: 40 },
      }),
    };
    // Pointer is over `top`; buried bottom ports must not get magnet highlights.
    // Top's west is at (40, 40) — 40wu away, outside magnet — so no highlights.
    expect(renderSvgOverlay(overBuried).querySelectorAll("[data-connect-highlight]")).toHaveLength(
      0,
    );

    // Near top's own east rim — only top should highlight.
    const nearTopEast: ConnectOverlayContext = {
      ...overBuried,
      pointerWorld: { x: 120, y: 40 },
      preview: sampleConnectPreview({
        sourceNodeId: asNodeId("bottom"),
        sourcePortId: "west",
        sourcePosition: { x: 0, y: 40 },
        pointerWorld: { x: 120, y: 40 },
      }),
    };
    expect(
      renderSvgOverlay(nearTopEast).querySelectorAll("[data-connect-highlight]").length,
    ).toBeGreaterThan(0);
  });
});
