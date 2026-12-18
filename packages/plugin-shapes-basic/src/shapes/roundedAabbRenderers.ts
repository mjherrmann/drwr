/**
 * Shared SVG / canvas / JSON renderers for AABB shapes that support corner radius
 * (rectangle, square).
 */

import type { NodeRecord, NodeTypeDefinition } from "@drwr/core";

import {
  applyCornerRadiusPayload,
  beginRoundedAabbPath,
  localAabbCornerRadii,
  withCornerRadiusPayload,
} from "./cornerRadius";
import {
  applySvgShapeStyle,
  drawCanvasNodeLabel,
  drawSvgNodeLabel,
  nodeRenderMetrics,
  strokeAndFillPath,
  SVG_NS,
} from "./renderUtils";

export function createRoundedAabbRenderers(): NodeTypeDefinition["renderers"] {
  return {
    svg: {
      drawLocal(group, node, localCtx): void {
        const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(node, localCtx.document);
        const { rx, ry } = localAabbCornerRadii(node);
        const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
        rect.setAttribute("x", "0");
        rect.setAttribute("y", "0");
        rect.setAttribute("width", String(node.bounds.width));
        rect.setAttribute("height", String(node.bounds.height));
        if (rx > 0 || ry > 0) {
          rect.setAttribute("rx", String(rx));
          rect.setAttribute("ry", String(ry));
        }
        applySvgShapeStyle(rect, node, strokeWidth);
        group.appendChild(rect);
        drawSvgNodeLabel(group, node, labelFontSize, labelColor, localCtx.labelEditTarget);
      },
    },
    canvas2d: {
      drawLocal(ctx, node, localCtx): void {
        const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(node, localCtx.document);
        const { rx, ry } = localAabbCornerRadii(node);
        strokeAndFillPath(ctx, node, strokeWidth, () => {
          beginRoundedAabbPath(ctx, node.bounds.width, node.bounds.height, rx, ry);
        });
        drawCanvasNodeLabel(ctx, node, labelFontSize, labelColor, localCtx.labelEditTarget);
      },
    },
    json: {
      serialize(node): Record<string, unknown> {
        return withCornerRadiusPayload(node, {
          width: node.bounds.width,
          height: node.bounds.height,
        });
      },
      deserialize(data, context): Partial<NodeRecord> {
        if (context?.nodeId !== undefined) {
          applyCornerRadiusPayload(
            { id: context.nodeId as NodeRecord["id"] } as NodeRecord,
            data,
          );
        }
        return {};
      },
    },
  };
}
