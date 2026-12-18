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

export const TRIANGLE_TYPE_ID = "triangle";

/**
 * Equilateral template: an equilateral triangle with base `width` has
 * `height = width · √3 / 2`. The base spans the full width and the apex sits at
 * the top-center, so the on-canvas polygon is truly equilateral (not the taller
 * isosceles shape a square bounding box would produce).
 */
const DEFAULT_WIDTH = 100;
const DEFAULT_HEIGHT = DEFAULT_WIDTH * (Math.sqrt(3) / 2);

const palette: PaletteItem = {
  typeId: TRIANGLE_TYPE_ID,
  label: "Triangle",
  category: "basic",
};

function triangleVertices(width: number, height: number): Point2[] {
  return [
    { x: width / 2, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
}

function nodeScale(node: { scaleX: number; scaleY: number }) {
  return { scaleX: node.scaleX, scaleY: node.scaleY };
}

export function createTriangleNodeType(): NodeTypeDefinition {
  return {
    typeId: TRIANGLE_TYPE_ID,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("triangle-placeholder" as NodeRecord["id"]),
        type: TRIANGLE_TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: (node, ctx) =>
      adaptivePerimeterPorts(node, ctx?.effectiveGridUnit ?? DEFAULT_GRID_UNIT_PX, {
        outlineRing: triangleVertices(node.bounds.width, node.bounds.height),
      }),
    ...polygonOutlineHandlers(triangleVertices),
    palette,
    renderers: {
      svg: {
        drawLocal(group, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(node, localCtx.document);
          const radius = getCornerRadius(node);
          const vertices = triangleVertices(node.bounds.width, node.bounds.height);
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
          const vertices = triangleVertices(node.bounds.width, node.bounds.height);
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
