/**
 * Marquee overlay — dashed world-space rectangle during drag-select.
 * Stroke + dash stay screen-constant across zoom.
 */

import { screenSizeToWorld } from "../geometry";
import type { SelectionOverlayContext, SelectionOverlayRenderer } from "../plugins/types";

const SVG_NS = "http://www.w3.org/2000/svg";
const MARQUEE_STROKE = "#2563eb";
const MARQUEE_STROKE_WIDTH = 1.5;
const MARQUEE_DASH = [6, 4] as const;

export function createMarqueeOverlayRenderer(): SelectionOverlayRenderer {
  return {
    renderSvg(worldRoot, ctx: SelectionOverlayContext): void {
      const rect = ctx.marqueeRect;
      if (rect === null) return;

      const element = worldRoot.ownerDocument.createElementNS(SVG_NS, "rect");
      element.setAttribute("x", String(rect.x));
      element.setAttribute("y", String(rect.y));
      element.setAttribute("width", String(rect.width));
      element.setAttribute("height", String(rect.height));
      element.setAttribute("fill", "none");
      element.setAttribute("stroke", MARQUEE_STROKE);
      element.setAttribute("stroke-width", String(MARQUEE_STROKE_WIDTH));
      element.setAttribute("vector-effect", "non-scaling-stroke");
      // With non-scaling-stroke the browser renders the stroke (including dash)
      // in screen-space, bypassing the group transform. Use raw screen-px values.
      element.setAttribute("stroke-dasharray", MARQUEE_DASH.join(" "));
      element.setAttribute("data-marquee-rect", "true");
      worldRoot.appendChild(element);
    },

    renderCanvas2d(canvasCtx: CanvasRenderingContext2D, ctx: SelectionOverlayContext): void {
      const rect = ctx.marqueeRect;
      if (rect === null) return;

      const zoom = ctx.document.viewport.zoom;
      canvasCtx.save();
      canvasCtx.strokeStyle = MARQUEE_STROKE;
      canvasCtx.lineWidth = screenSizeToWorld(MARQUEE_STROKE_WIDTH, zoom);
      canvasCtx.setLineDash(MARQUEE_DASH.map((segment) => screenSizeToWorld(segment, zoom)));
      canvasCtx.strokeRect(rect.x, rect.y, rect.width, rect.height);
      canvasCtx.restore();
    },
  };
}
