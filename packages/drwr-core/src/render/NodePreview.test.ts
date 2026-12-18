// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import { DefaultNodeRegistry } from "../plugins";
import { createNodeRecord } from "../store";
import { asNodeId, type NodeRecord } from "../types";
import type { NodeRendererTriad, NodeTypeDefinition } from "../plugins/types";
import { renderNodePreviewSvg } from "./NodePreview";

const SVG_NS = "http://www.w3.org/2000/svg";
const SHAPE_SELECTOR = "rect, circle, ellipse, polygon, path";

const FULL_TRIAD: NodeRendererTriad = {
  svg: {
    drawLocal(group): void {
      const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
      rect.setAttribute("width", "10");
      rect.setAttribute("height", "10");
      group.appendChild(rect);
    },
  },
  canvas2d: { drawLocal: () => {} },
  json: { serialize: () => ({}), deserialize: () => ({}) },
};

function drawRect(group: SVGGElement, node: NodeRecord): void {
  const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", "0");
  rect.setAttribute("y", "0");
  rect.setAttribute("width", String(node.bounds.width));
  rect.setAttribute("height", String(node.bounds.height));
  group.appendChild(rect);
}

function drawEllipse(group: SVGGElement, node: NodeRecord): void {
  const ellipse = group.ownerDocument.createElementNS(SVG_NS, "ellipse");
  ellipse.setAttribute("cx", String(node.bounds.width / 2));
  ellipse.setAttribute("cy", String(node.bounds.height / 2));
  ellipse.setAttribute("rx", String(node.bounds.width / 2));
  ellipse.setAttribute("ry", String(node.bounds.height / 2));
  group.appendChild(ellipse);
}

function drawPolygon(group: SVGGElement, node: NodeRecord): void {
  const { width, height } = node.bounds;
  const polygon = group.ownerDocument.createElementNS(SVG_NS, "polygon");
  polygon.setAttribute(
    "points",
    `${width / 2},0 ${width},${height / 2} ${width / 2},${height} 0,${height / 2}`,
  );
  group.appendChild(polygon);
}

function drawPath(group: SVGGElement): void {
  const path = group.ownerDocument.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M0 10 L20 10");
  group.appendChild(path);
}

/** Minimal stand-ins for the five basic palette shapes (no plugin dependency). */
function createBasicPreviewTestTypes(): readonly NodeTypeDefinition[] {
  const square: NodeTypeDefinition = {
    typeId: "square",
    createDefault(): NodeRecord {
      return createNodeRecord({
        id: asNodeId("square-preview"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      });
    },
    getPorts: () => [],
    renderers: { ...FULL_TRIAD, svg: { drawLocal: drawRect } },
  };

  const rectangle: NodeTypeDefinition = {
    typeId: "rectangle",
    createDefault(): NodeRecord {
      return createNodeRecord({
        id: asNodeId("rectangle-preview"),
        type: "rectangle",
        bounds: { x: 0, y: 0, width: 120, height: 80 },
      });
    },
    getPorts: () => [],
    renderers: { ...FULL_TRIAD, svg: { drawLocal: drawRect } },
  };

  const diamond: NodeTypeDefinition = {
    typeId: "diamond",
    createDefault(): NodeRecord {
      return createNodeRecord({
        id: asNodeId("diamond-preview"),
        type: "diamond",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      });
    },
    getPorts: () => [],
    renderers: { ...FULL_TRIAD, svg: { drawLocal: drawPolygon } },
  };

  const circle: NodeTypeDefinition = {
    typeId: "circle",
    createDefault(): NodeRecord {
      return createNodeRecord({
        id: asNodeId("circle-preview"),
        type: "circle",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      });
    },
    getPorts: () => [],
    renderers: { ...FULL_TRIAD, svg: { drawLocal: drawEllipse } },
  };

  const cylinder: NodeTypeDefinition = {
    typeId: "cylinder",
    createDefault(): NodeRecord {
      return createNodeRecord({
        id: asNodeId("cylinder-preview"),
        type: "cylinder",
        bounds: { x: 0, y: 0, width: 80, height: 100 },
      });
    },
    getPorts: () => [],
    renderers: { ...FULL_TRIAD, svg: { drawLocal: drawPath } },
  };

  return [square, rectangle, diamond, circle, cylinder];
}

function registryWithBasicShapes(): DefaultNodeRegistry {
  const registry = new DefaultNodeRegistry();
  for (const def of createBasicPreviewTestTypes()) {
    registry.register(def);
  }
  return registry;
}

function hasShapePrimitive(svg: SVGSVGElement): boolean {
  return svg.querySelector(SHAPE_SELECTOR) !== null;
}

function mockPreviewType(width: number, height: number, typeId = "mock.preview"): NodeTypeDefinition {
  return {
    typeId,
    createDefault(): NodeRecord {
      return createNodeRecord({
        id: asNodeId("mock-preview"),
        type: typeId,
        bounds: { x: 0, y: 0, width, height },
      });
    },
    getPorts: () => [],
    renderers: FULL_TRIAD,
  };
}

describe("renderNodePreviewSvg", () => {
  const registry = registryWithBasicShapes();

  it.each(["square", "rectangle", "diamond", "circle", "cylinder"] as const)(
    "returns an SVG preview with a shape primitive for %s",
    (typeId) => {
      const svg = renderNodePreviewSvg(registry, document, typeId);
      expect(svg).toBeInstanceOf(SVGSVGElement);
      expect(hasShapePrimitive(svg)).toBe(true);
      expect(svg.getAttribute("data-preview-type-id")).toBe(typeId);
    },
  );

  it("sets viewBox from default bounds plus padding for square", () => {
    const svg = renderNodePreviewSvg(registry, document, "square", { padding: 4 });
    expect(svg.getAttribute("viewBox")).toBe("-4 -4 88 88");
  });

  it("sets preserveAspectRatio to xMidYMid meet", () => {
    const svg = renderNodePreviewSvg(registry, document, "square");
    expect(svg.getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
  });

  it("marks the preview non-interactive", () => {
    const svg = renderNodePreviewSvg(registry, document, "circle");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.style.pointerEvents).toBe("none");
  });

  it("paints shapes with theme CSS variables so light/dark chrome stay in sync", () => {
    const typeId = "theme.preview.fill";
    const registryWithStyle = new DefaultNodeRegistry();
    registryWithStyle.register({
      typeId,
      createDefault(): NodeRecord {
        return createNodeRecord({
          id: asNodeId("theme-preview"),
          type: typeId,
          bounds: { x: 0, y: 0, width: 40, height: 40 },
          style: {
            fill: "#4a4a52",
            stroke: "#d4d4d8",
            strokeWidth: 1,
            strokeDasharray: "solid",
            fillOpacity: 1,
            strokeOpacity: 1,
          },
        });
      },
      getPorts: () => [],
      renderers: {
        ...FULL_TRIAD,
        svg: {
          drawLocal(group, node): void {
            const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
            rect.setAttribute("width", String(node.bounds.width));
            rect.setAttribute("height", String(node.bounds.height));
            rect.setAttribute("fill", node.style.fill);
            rect.setAttribute("stroke", node.style.stroke);
            group.appendChild(rect);
          },
        },
      },
    });

    const svg = renderNodePreviewSvg(registryWithStyle, document, typeId);
    const rect = svg.querySelector("rect");
    expect(rect).not.toBeNull();
    expect(rect!.getAttribute("fill")).toBe("var(--palette-shape-fill, #e4e4e7)");
    expect(rect!.getAttribute("stroke")).toBe("var(--palette-shape-stroke, #52525b)");
  });

  it("keeps template fill/stroke when useDocumentStyleDefaults is false", () => {
    const typeId = "preview.fixedStyle";
    const registryFixed = new DefaultNodeRegistry();
    registryFixed.register({
      typeId,
      useDocumentStyleDefaults: false,
      createDefault(): NodeRecord {
        return createNodeRecord({
          id: asNodeId("fixed-style"),
          type: typeId,
          bounds: { x: 0, y: 0, width: 40, height: 40 },
          style: {
            fill: "#fde68a",
            stroke: "#ca8a04",
            strokeWidth: 1,
            strokeDasharray: "solid",
            fillOpacity: 1,
            strokeOpacity: 1,
          },
        });
      },
      getPorts: () => [],
      renderers: {
        ...FULL_TRIAD,
        svg: {
          drawLocal(group, node): void {
            const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
            rect.setAttribute("width", String(node.bounds.width));
            rect.setAttribute("height", String(node.bounds.height));
            rect.setAttribute("fill", node.style.fill);
            rect.setAttribute("stroke", node.style.stroke);
            group.appendChild(rect);
          },
        },
      },
    });

    const svg = renderNodePreviewSvg(registryFixed, document, typeId);
    const rect = svg.querySelector("rect");
    expect(rect).not.toBeNull();
    expect(rect!.getAttribute("fill")).toBe("#fde68a");
    expect(rect!.getAttribute("stroke")).toBe("#ca8a04");
  });

  it("throws for an unknown typeId", () => {
    expect(() => renderNodePreviewSvg(registry, document, "not-a-type")).toThrow(
      /not-a-type/,
    );
  });

  it("letterboxes rectangle and square in the same tile without distortion", () => {
    const tile = 48;
    const square = renderNodePreviewSvg(registry, document, "square", { size: tile });
    const rectangle = renderNodePreviewSvg(registry, document, "rectangle", { size: tile });

    expect(square.getAttribute("width")).toBe(String(tile));
    expect(square.getAttribute("height")).toBe(String(tile));
    expect(rectangle.getAttribute("width")).toBe(String(tile));
    expect(rectangle.getAttribute("height")).toBe(String(tile));

    expect(square.getAttribute("viewBox")).toBe("-4 -4 88 88");
    expect(rectangle.getAttribute("viewBox")).toBe("-4 -4 128 88");
    expect(square.getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
    expect(rectangle.getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
  });

  it("applies palettePreview bounds and style overrides without changing createDefault", () => {
    const typeId = "preview.paletteOverrides";
    const registryPreview = new DefaultNodeRegistry();
    registryPreview.register({
      typeId,
      useDocumentStyleDefaults: false,
      palettePreview: {
        bounds: { width: 64, height: 40 },
        style: { fillOpacity: 0, strokeOpacity: 0 },
        label: { fontSize: 18 },
      },
      createDefault(): NodeRecord {
        return createNodeRecord({
          id: asNodeId("flat"),
          type: typeId,
          bounds: { x: 0, y: 0, width: 160, height: 40 },
          style: {
            fill: "#ffffff",
            stroke: "#171717",
            strokeWidth: 1,
            strokeDasharray: "solid",
            fillOpacity: 0,
            strokeOpacity: 0,
          },
          label: { text: "Text" },
        });
      },
      getPorts: () => [],
      renderers: {
        ...FULL_TRIAD,
        svg: {
          drawLocal(group, node): void {
            const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
            rect.setAttribute("width", String(node.bounds.width));
            rect.setAttribute("height", String(node.bounds.height));
            rect.setAttribute("fill", node.style.fill);
            rect.setAttribute("fill-opacity", String(node.style.fillOpacity));
            rect.setAttribute("stroke", node.style.stroke);
            rect.setAttribute("stroke-opacity", String(node.style.strokeOpacity));
            group.appendChild(rect);
            const text = group.ownerDocument.createElementNS(SVG_NS, "text");
            text.textContent = node.label.text;
            text.setAttribute("font-size", String(node.label.fontSize ?? 12));
            group.appendChild(text);
          },
        },
      },
    });

    const template = registryPreview.get(typeId)!.createDefault();
    expect(template.bounds).toEqual({ x: 0, y: 0, width: 160, height: 40 });
    expect(template.style.fillOpacity).toBe(0);

    const svg = renderNodePreviewSvg(registryPreview, document, typeId);
    expect(svg.getAttribute("viewBox")).toBe("-4 -4 72 48");
    const rect = svg.querySelector("rect");
    expect(rect!.getAttribute("width")).toBe("64");
    expect(rect!.getAttribute("height")).toBe("40");
    expect(rect!.getAttribute("fill-opacity")).toBe("0");
    expect(rect!.getAttribute("stroke-opacity")).toBe("0");
    expect(svg.querySelector("text")?.getAttribute("font-size")).toBe("18");
  });

  it("uses palettePreview.drawSvg instead of drawLocal when provided", () => {
    const typeId = "preview.customDraw";
    const registryCustom = new DefaultNodeRegistry();
    let drawLocalCalls = 0;
    registryCustom.register({
      typeId,
      palettePreview: {
        bounds: { width: 40, height: 40 },
        drawSvg(group): void {
          const line = group.ownerDocument.createElementNS(SVG_NS, "line");
          line.setAttribute("data-custom-palette", "1");
          group.appendChild(line);
        },
      },
      createDefault(): NodeRecord {
        return createNodeRecord({
          id: asNodeId("n"),
          type: typeId,
          bounds: { x: 0, y: 0, width: 80, height: 80 },
        });
      },
      getPorts: () => [],
      renderers: {
        ...FULL_TRIAD,
        svg: {
          drawLocal(): void {
            drawLocalCalls += 1;
          },
        },
      },
    });

    const svg = renderNodePreviewSvg(registryCustom, document, typeId);
    expect(drawLocalCalls).toBe(0);
    expect(svg.querySelector('[data-custom-palette="1"]')).not.toBeNull();
  });
});

describe("Property 1: Preview uses canonical render path", () => {
  it("invokes createDefault and drawLocal inside a Node_Shape_Group inner group", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 8, max: 160 }),
        fc.integer({ min: 8, max: 160 }),
        (width, height) => {
          const typeId = `prop.preview.${width}x${height}`;
          const createDefault = vi.fn((): NodeRecord =>
            createNodeRecord({
              id: asNodeId("prop-node"),
              type: typeId,
              bounds: { x: 0, y: 0, width, height },
            }),
          );
          const drawLocal = vi.fn(FULL_TRIAD.svg.drawLocal);

          const def: NodeTypeDefinition = {
            typeId,
            createDefault,
            getPorts: () => [],
            renderers: {
              ...FULL_TRIAD,
              svg: { drawLocal },
            },
          };

          const registry = new DefaultNodeRegistry();
          registry.register(def);

          const svg = renderNodePreviewSvg(registry, document, typeId);
          expect(createDefault).toHaveBeenCalledTimes(1);
          expect(drawLocal).toHaveBeenCalledTimes(1);

          const inner = svg.querySelector("[data-node-transform='rotate-scale']");
          expect(inner).not.toBeNull();
          expect(drawLocal.mock.calls[0]![0]).toBe(inner);
        },
      ),
    );
  });
});

describe("Property 2: ViewBox encloses default bounds plus padding", () => {
  it("derives viewBox from default bounds and padding", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 240 }),
        fc.integer({ min: 1, max: 240 }),
        fc.integer({ min: 0, max: 32 }),
        (width, height, padding) => {
          const typeId = `prop.viewbox.${width}x${height}p${padding}`;
          const registry = new DefaultNodeRegistry();
          registry.register(mockPreviewType(width, height, typeId));

          const svg = renderNodePreviewSvg(registry, document, typeId, { padding });
          expect(svg.getAttribute("viewBox")).toBe(
            `${-padding} ${-padding} ${width + 2 * padding} ${height + 2 * padding}`,
          );
        },
      ),
    );
  });
});

describe("Property 3: Non-interactive preview element", () => {
  it("sets pointer-events none and aria-hidden on successful previews", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 200 }),
        fc.integer({ min: 1, max: 200 }),
        (width, height) => {
          const typeId = `prop.interactive.${width}x${height}`;
          const registry = new DefaultNodeRegistry();
          registry.register(mockPreviewType(width, height, typeId));

          const svg = renderNodePreviewSvg(registry, document, typeId);
          expect(svg.getAttribute("aria-hidden")).toBe("true");
          expect(svg.style.pointerEvents).toBe("none");
        },
      ),
    );
  });
});

describe("Property 4: Missing type fails fast", () => {
  it("throws an error that includes the requested typeId", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 40 }), (typeId) => {
        const registry = new DefaultNodeRegistry();
        expect(() => renderNodePreviewSvg(registry, document, typeId)).toThrow(typeId);
      }),
    );
  });
});
