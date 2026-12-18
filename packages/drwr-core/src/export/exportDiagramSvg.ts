/**
 * Offscreen SVG export — renders diagram content without grid or UI chrome.
 */

import { SvgSurface } from "../render/SvgSurface";
import type { IDiagramEngine } from "../engine/types";
import { prepareExport } from "./prepareExport";
import type { ExportOptions } from "./types";

/**
 * Render the diagram to a standalone SVG XML string.
 *
 * The root `<svg>` uses `viewBox`, `width`, and `height` matching export bounds.
 */
export function exportDiagramSvg(engine: IDiagramEngine, options: ExportOptions): string {
  const { bounds, scene } = prepareExport(engine, options);

  const container = document.createElement("div");
  const surface = new SvgSurface();
  surface.mount(container);
  surface.setViewportTransform({ panX: 0, panY: 0, zoom: 1 });
  surface.resize(bounds.width, bounds.height);
  surface.renderScene(scene);

  const svg = container.querySelector("svg");
  if (svg === null) {
    surface.unmount();
    throw new Error("exportDiagramSvg failed: mounted surface did not produce an <svg> element");
  }

  svg.setAttribute(
    "viewBox",
    `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`,
  );
  svg.setAttribute("width", String(bounds.width));
  svg.setAttribute("height", String(bounds.height));

  const backgroundColor = options.backgroundColor;
  if (backgroundColor != null && backgroundColor !== "") {
    const rect = svg.ownerDocument.createElementNS(
      "http://www.w3.org/2000/svg",
      "rect",
    );
    rect.setAttribute("data-export-background", "true");
    rect.setAttribute("x", String(bounds.x));
    rect.setAttribute("y", String(bounds.y));
    rect.setAttribute("width", String(bounds.width));
    rect.setAttribute("height", String(bounds.height));
    rect.setAttribute("fill", backgroundColor);
    svg.insertBefore(rect, svg.firstChild);
  }

  const xml = new XMLSerializer().serializeToString(svg);
  surface.unmount();
  return xml;
}
