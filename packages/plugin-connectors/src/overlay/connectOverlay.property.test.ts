// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  computeEffectiveGridUnit,
  startArrowPortIdsFromOffer,
  type ConnectOverlayContext,
  type Point,
} from "@drwr/core";
import { PORT_MAGNET_RADIUS, PORT_VISIBILITY_RADIUS } from "../config";
import { makeDocument, makeNodeRegistry, sampleConnectPreview, squareNode } from "../testUtils";
import { createConnectOverlayRenderer } from "./connectOverlay";

const SVG_NS = "http://www.w3.org/2000/svg";

const BASIC_TYPES = [
  "square",
  "rectangle",
  "diamond",
  "triangle",
  "circle",
  "cylinder",
  "postit",
  "text",
] as const;

function renderSvgOverlay(ctx: ConnectOverlayContext): SVGGElement {
  const worldRoot = document.createElementNS(SVG_NS, "g");
  createConnectOverlayRenderer().renderSvg(worldRoot, ctx);
  return worldRoot;
}

function positiveDim() {
  return fc.double({ min: 20, max: 400, noNaN: true, noDefaultInfinity: true });
}

function overlayContextForNodes(
  nodes: ReturnType<typeof squareNode>[],
  options: {
    preview?: ConnectOverlayContext["preview"];
    hoveredNodeId?: ConnectOverlayContext["hoveredNodeId"];
    pointerWorld?: Point | null;
  } = {},
): ConnectOverlayContext {
  const hoveredNodeId = options.hoveredNodeId ?? null;
  const first = nodes[0];
  const defaultPointer =
    first === undefined
      ? null
      : {
          x: first.bounds.x + first.bounds.width / 2,
          y: first.bounds.y,
        };
  return {
    document: makeDocument(nodes),
    nodeRegistry: makeNodeRegistry(),
    hoveredNodeId,
    pointerWorld:
      options.pointerWorld !== undefined
        ? options.pointerWorld
        : hoveredNodeId !== null
          ? defaultPointer
          : null,
    preview: options.preview ?? null,
  };
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

describe("Property 2: Hover overlay locality", () => {
  it("always shows start arrows and remaining offer dots on the hovered node", () => {
    fc.assert(
      fc.property(
        positiveDim(),
        positiveDim(),
        fc.constantFrom(...BASIC_TYPES),
        (w, h, type) => {
          const node = squareNode("n1", { x: 0, y: 0, width: w, height: h }, { type });
          const other = squareNode("n2", { x: w + 80, y: 0, width: w, height: h }, { type });
          const pointerWorld = { x: w / 2, y: 0 };
          const ctx = overlayContextForNodes([node, other], {
            hoveredNodeId: node.id,
            pointerWorld,
          });
          const root = renderSvgOverlay(ctx);

          const unit = computeEffectiveGridUnit(
            ctx.document.grid.gridUnitPx,
            ctx.document.viewport.zoom,
          );
          const registry = makeNodeRegistry();
          const offer = [...registry.getPorts(node, { effectiveGridUnit: unit })];
          const arrowIds = startArrowPortIdsFromOffer(offer);
          const expectedArrows = offer.filter((p) => arrowIds.has(p.id)).length;
          const expectedDots = offer.filter((p) => !arrowIds.has(p.id)).length;

          expect(root.querySelectorAll("[data-connect-start-arrow]")).toHaveLength(expectedArrows);
          expect(root.querySelectorAll("[data-connect-port-dot]")).toHaveLength(expectedDots);
          expect(root.querySelectorAll("[data-connect-port]")).toHaveLength(
            expectedArrows + expectedDots,
          );

          for (const el of root.querySelectorAll("[data-connect-port-dot]")) {
            const x = Number(el.getAttribute("data-port-x"));
            // Must not draw ports from the other node.
            expect(x).toBeLessThan(w + 40);
          }
          for (const el of root.querySelectorAll("[data-connect-start-arrow]")) {
            const x = Number(el.getAttribute("data-port-x"));
            expect(x).toBeLessThan(w + 40);
          }
        },
      ),
      { numRuns: 30 },
    );
  });
});

describe("Property 3: Proximity superset of magnet during drag", () => {
  it("proximity ports are within visibility radius and include magnet highlights", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 500, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 500, noNaN: true, noDefaultInfinity: true }),
        (px, py) => {
          const nodes = [
            squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }),
            squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }),
          ];
          const pointerWorld = { x: px, y: py };
          const ctx = overlayContextForNodes(nodes, {
            preview: sampleConnectPreview({ pointerWorld }),
          });
          const root = renderSvgOverlay(ctx);

          const proximity = [...root.querySelectorAll("[data-connect-proximity-port]")];
          const highlights = [...root.querySelectorAll("[data-connect-highlight]")];

          for (const el of proximity) {
            const cx = Number(el.getAttribute("data-x"));
            const cy = Number(el.getAttribute("data-y"));
            expect(distance({ x: cx, y: cy }, pointerWorld)).toBeLessThanOrEqual(
              PORT_VISIBILITY_RADIUS + 0.01,
            );
          }

          for (const el of highlights) {
            const cx = Number(el.getAttribute("cx"));
            const cy = Number(el.getAttribute("cy"));
            expect(distance({ x: cx, y: cy }, pointerWorld)).toBeLessThanOrEqual(
              PORT_MAGNET_RADIUS + 0.01,
            );
          }

          expect(PORT_VISIBILITY_RADIUS).toBeGreaterThan(PORT_MAGNET_RADIUS);
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe("Property: Routed connector preview during drag", () => {
  it("draws a routed connector preview while dragging", () => {
    fc.assert(
      fc.property(
        fc.record({
          sx: fc.double({ min: 0, max: 300, noNaN: true, noDefaultInfinity: true }),
          sy: fc.double({ min: 0, max: 300, noNaN: true, noDefaultInfinity: true }),
          px: fc.double({ min: 0, max: 500, noNaN: true, noDefaultInfinity: true }),
          py: fc.double({ min: 0, max: 500, noNaN: true, noDefaultInfinity: true }),
        }),
        ({ sx, sy, px, py }) => {
          const ctx = overlayContextForNodes(
            [
              squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }),
              squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }),
            ],
            {
              preview: sampleConnectPreview({
                sourcePosition: { x: sx, y: sy },
                pointerWorld: { x: px, y: py },
              }),
            },
          );
          const root = renderSvgOverlay(ctx);
          const preview = root.querySelector("[data-connect-connector-preview]");
          expect(preview).not.toBeNull();
          expect(preview!.querySelector("path")).not.toBeNull();
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe("Property: hover/drag gating in overlay renderer", () => {
  it("draws nothing when idle without hover", () => {
    const ctx = overlayContextForNodes([
      squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }),
    ]);
    const root = renderSvgOverlay(ctx);
    expect(root.querySelectorAll("[data-connect-port]")).toHaveLength(0);
    expect(root.querySelector("[data-connect-connector-preview]")).toBeNull();
  });
});
