// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import type { SelectionOverlayContext } from "../plugins/types";

import { createMarqueeOverlayRenderer } from "./marqueeOverlay";

const SVG_NS = "http://www.w3.org/2000/svg";

function renderSvg(ctx: SelectionOverlayContext): SVGGElement {
  const worldRoot = document.createElementNS(SVG_NS, "g");
  createMarqueeOverlayRenderer().renderSvg(worldRoot, ctx);
  return worldRoot;
}

describe("createMarqueeOverlayRenderer", () => {
  const baseCtx: SelectionOverlayContext = {
    document: {
      id: "doc" as never,
      name: "t",
      version: 1,
      viewport: { panX: 0, panY: 0, zoom: 1 },
      grid: { gridUnitPx: 16, snapEnabled: true },
      nodes: [],
      connectors: [],
    },
    nodeRegistry: { get: () => undefined } as never,
    selection: { nodeIds: [], connectorIds: [], groupIds: [] },
    marqueeRect: null,
  };

  it("draws a dashed marquee rect when marqueeRect is set", () => {
    const root = renderSvg({
      ...baseCtx,
      marqueeRect: { x: 10, y: 20, width: 100, height: 50 },
    });
    const rect = root.querySelector("[data-marquee-rect]");
    expect(rect).not.toBeNull();
    expect(rect!.getAttribute("stroke-dasharray")).toBe("6 4");
    expect(rect!.getAttribute("stroke-width")).toBe("1.5");
    expect(rect!.getAttribute("vector-effect")).toBe("non-scaling-stroke");
    expect(rect!.getAttribute("x")).toBe("10");
    expect(rect!.getAttribute("width")).toBe("100");
  });

  it("keeps marquee stroke width and dash constant regardless of zoom", () => {
    const root = renderSvg({
      ...baseCtx,
      document: {
        ...baseCtx.document,
        viewport: { panX: 0, panY: 0, zoom: 2 },
      },
      marqueeRect: { x: 10, y: 20, width: 100, height: 50 },
    });
    const rect = root.querySelector("[data-marquee-rect]")!;
    expect(rect.getAttribute("stroke-width")).toBe("1.5");
    expect(rect.getAttribute("vector-effect")).toBe("non-scaling-stroke");
    // non-scaling-stroke renders dash in screen-space; values stay constant.
    expect(rect.getAttribute("stroke-dasharray")).toBe("6 4");
  });

  it("draws nothing when marqueeRect is null", () => {
    const root = renderSvg(baseCtx);
    expect(root.querySelector("[data-marquee-rect]")).toBeNull();
  });
});
