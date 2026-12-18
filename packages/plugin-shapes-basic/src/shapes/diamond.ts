import {
  adaptivePerimeterPorts,
  createNodeRecord,
  DEFAULT_GRID_UNIT_PX,
  type NodeRecord,
  type NodeTypeDefinition,
  type PaletteItem,
} from "@drwr/core";

import {
  applyCornerRadiusPayload,
  getCornerRadius,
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
import {
  beginRoundedPolygonPath,
  roundedPolygonSvgPath,
  type Point2,
} from "./roundedPolygon";
import { polygonOutlineHandlers } from "../ports/polygonOutline";

export const DIAMOND_TYPE_ID = "diamond";

const DEFAULT_SIZE = 100;

const palette: PaletteItem = {
  typeId: DIAMOND_TYPE_ID,
  label: "Diamond",
  category: "basic",
};

function diamondVertices(width: number, height: number): Point2[] {
  const cx = width / 2;
  const cy = height / 2;
  return [
    { x: cx, y: 0 },
    { x: width, y: cy },
    { x: cx, y: height },
    { x: 0, y: cy },
  ];
}

function nodeScale(node: { scaleX: number; scaleY: number }) {
  return { scaleX: node.scaleX, scaleY: node.scaleY };
}

export function createDiamondNodeType(): NodeTypeDefinition {
  return {
    typeId: DIAMOND_TYPE_ID,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("diamond-placeholder" as NodeRecord["id"]),
        type: DIAMOND_TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: DEFAULT_SIZE, height: DEFAULT_SIZE },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: (node, ctx) =>
      adaptivePerimeterPorts(node, ctx?.effectiveGridUnit ?? DEFAULT_GRID_UNIT_PX, {
        outlineRing: diamondVertices(node.bounds.width, node.bounds.height),
      }),
    ...polygonOutlineHandlers(diamondVertices),
    palette,
    renderers: {
      svg: {
        drawLocal(group, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(node, localCtx.document);
          const radius = getCornerRadius(node);
          const vertices = diamondVertices(node.bounds.width, node.bounds.height);
          const scale = nodeScale(node);
          const el = group.ownerDocument.createElementNS(SVG_NS, radius > 0 ? "path" : "polygon");
          if (radius > 0) {
            el.setAttribute("d", roundedPolygonSvgPath(vertices, radius, scale));
          } else {
            el.setAttribute(
              "points",
              vertices.map((p) => `${p.x},${p.y}`).join(" "),
            );
          }
          applySvgShapeStyle(el, node, strokeWidth);
          group.appendChild(el);
          drawSvgNodeLabel(group, node, labelFontSize, labelColor, localCtx.labelEditTarget);
        },
      },
      canvas2d: {
        drawLocal(ctx, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(node, localCtx.document);
          const radius = getCornerRadius(node);
          const vertices = diamondVertices(node.bounds.width, node.bounds.height);
          strokeAndFillPath(ctx, node, strokeWidth, () => {
            beginRoundedPolygonPath(ctx, vertices, radius, nodeScale(node));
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
    },
  };
}
