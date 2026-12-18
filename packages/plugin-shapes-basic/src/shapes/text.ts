import {
  adaptivePerimeterPorts,
  createNodeRecord,
  DEFAULT_GRID_UNIT_PX,
  type NodeRecord,
  type NodeTypeDefinition,
  type PaletteItem,
} from "@drwr/core";

import {
  applySvgShapeStyle,
  drawCanvasNodeLabel,
  drawSvgNodeLabel,
  nodeRenderMetrics,
  strokeAndFillPath,
  SVG_NS,
} from "./renderUtils";

export const TEXT_TYPE_ID = "text";

const DEFAULT_WIDTH = 160;
const DEFAULT_HEIGHT = 40;

/** White fill kept when opacity is raised; invisible until fillOpacity > 0. */
const DEFAULT_FILL = "#ffffff";
const DEFAULT_STROKE = "#171717";

const palette: PaletteItem = {
  typeId: TEXT_TYPE_ID,
  label: "Text",
  category: "common",
};

export function createTextNodeType(): NodeTypeDefinition {
  return {
    typeId: TEXT_TYPE_ID,
    useDocumentStyleDefaults: false,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("text-placeholder" as NodeRecord["id"]),
        type: TEXT_TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
        style: partial?.style ?? {
          fill: DEFAULT_FILL,
          stroke: DEFAULT_STROKE,
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 0,
          strokeOpacity: 0,
        },
        label: partial?.label ?? { text: "Text" },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: (node, ctx) =>
      adaptivePerimeterPorts(node, ctx?.effectiveGridUnit ?? DEFAULT_GRID_UNIT_PX),
    palette,
    // Thumbnail-only: readable type without dominating the tile.
    // Placed nodes keep createDefault label size / transparent chrome.
    palettePreview: {
      bounds: { width: 64, height: 40 },
      style: {
        fillOpacity: 0,
        strokeOpacity: 0,
      },
      label: { fontSize: 18 },
    },
    renderers: {
      svg: {
        drawLocal(group, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(
            node,
            localCtx.document,
          );
          const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
          rect.setAttribute("x", "0");
          rect.setAttribute("y", "0");
          rect.setAttribute("width", String(node.bounds.width));
          rect.setAttribute("height", String(node.bounds.height));
          applySvgShapeStyle(rect, node, strokeWidth);
          group.appendChild(rect);
          drawSvgNodeLabel(group, node, labelFontSize, labelColor, localCtx.labelEditTarget);
        },
      },
      canvas2d: {
        drawLocal(ctx, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(
            node,
            localCtx.document,
          );
          strokeAndFillPath(ctx, node, strokeWidth, () => {
            ctx.beginPath();
            ctx.rect(0, 0, node.bounds.width, node.bounds.height);
          });
          drawCanvasNodeLabel(ctx, node, labelFontSize, labelColor, localCtx.labelEditTarget);
        },
      },
      json: {
        serialize(node): Record<string, unknown> {
          return { width: node.bounds.width, height: node.bounds.height };
        },
        deserialize(): Partial<NodeRecord> {
          return {};
        },
      },
    },
  };
}
