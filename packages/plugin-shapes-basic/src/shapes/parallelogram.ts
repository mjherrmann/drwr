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

export const PARALLELOGRAM_TYPE_ID = "parallelogram";

/** Default template matches rectangle aspect (flowchart I/O shape). */
const DEFAULT_WIDTH = 120;
const DEFAULT_HEIGHT = 80;

const palette: PaletteItem = {
  typeId: PARALLELOGRAM_TYPE_ID,
  label: "Parallelogram",
  category: "basic",
};

/**
 * Flowchart-style parallelogram: horizontal top/bottom, slanted sides.
 * Skew is 35% of width so the silhouette stays distinct from a rectangle in the palette.
 */
export function parallelogramVertices(width: number, height: number): Point2[] {
  const skew = Math.min(width * 0.35, width * 0.45);
  return [
    { x: skew, y: 0 },
    { x: width, y: 0 },
    { x: width - skew, y: height },
    { x: 0, y: height },
  ];
}

function nodeScale(node: { scaleX: number; scaleY: number }) {
  return { scaleX: node.scaleX, scaleY: node.scaleY };
}

export function createParallelogramNodeType(): NodeTypeDefinition {
  return {
    typeId: PARALLELOGRAM_TYPE_ID,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("parallelogram-placeholder" as NodeRecord["id"]),
        type: PARALLELOGRAM_TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: (node, ctx) =>
      adaptivePerimeterPorts(node, ctx?.effectiveGridUnit ?? DEFAULT_GRID_UNIT_PX, {
        outlineRing: parallelogramVertices(node.bounds.width, node.bounds.height),
      }),
    ...polygonOutlineHandlers(parallelogramVertices),
    palette,
    renderers: {
      svg: {
        drawLocal(group, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(node, localCtx.document);
          const radius = getCornerRadius(node);
          const vertices = parallelogramVertices(node.bounds.width, node.bounds.height);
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
          const vertices = parallelogramVertices(node.bounds.width, node.bounds.height);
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
