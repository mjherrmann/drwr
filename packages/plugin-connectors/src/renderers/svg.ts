/**
 * SVG connector renderer — draws the routed path, endpoint arrow heads, and the
 * optional midpoint label.
 */

import type { ConnectorSvgRenderer } from "@drwr/core";
import {
  effectiveDiagramDefaults,
  effectiveLabelColor,
  effectiveLabelFontSize,
  isEditingConnectorLabel,
  labelAtPathMidpoint,
} from "@drwr/core";

import { decoratedStrokeToSvgPath } from "../crossings/batchDraw";
import { connectorArrowShapes } from "./decorations";
import {
  applySvgConnectorStyle,
  drawSvgArrowHead,
  drawSvgConnectorLabel,
  SVG_NS,
} from "./renderUtils";

export const connectorSvgRenderer: ConnectorSvgRenderer = {
  drawPath(group, connector, path, ctx): void {
    const fallback = effectiveDiagramDefaults(ctx.document);
    const strokeWidth = connector.style.strokeWidth;
    const labelFontSize = effectiveLabelFontSize(connector.label, fallback.labelFontSize);
    const labelColor = effectiveLabelColor(connector.label, fallback.labelColor);
    const decorated = ctx.connectorDecoratedStroke;
    const pathData =
      decorated !== undefined && decorated !== null && decorated.opcodes.length > 0
        ? decoratedStrokeToSvgPath(decorated.opcodes)
        : path.svgPath;
    if (pathData.length > 0) {
      const element = group.ownerDocument.createElementNS(SVG_NS, "path");
      element.setAttribute("d", pathData);
      applySvgConnectorStyle(element, connector, strokeWidth);
      group.appendChild(element);
    }

    const arrows = connectorArrowShapes(connector, path, strokeWidth);
    if (arrows.start !== undefined) {
      drawSvgArrowHead(
        group,
        arrows.start,
        connector.style.stroke,
        strokeWidth,
        connector.style.opacity,
      );
    }
    if (arrows.end !== undefined) {
      drawSvgArrowHead(
        group,
        arrows.end,
        connector.style.stroke,
        strokeWidth,
        connector.style.opacity,
      );
    }

    if (connector.label !== undefined && !isEditingConnectorLabel(ctx.labelEditTarget, connector.id)) {
      const midpoint = labelAtPathMidpoint(path.points);
      if (midpoint !== null) {
        drawSvgConnectorLabel(
          group,
          connector.id,
          connector.label,
          midpoint,
          labelFontSize,
          labelColor,
        );
      }
    }
  },
};
