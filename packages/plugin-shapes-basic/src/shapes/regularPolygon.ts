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

export interface RegularPolygonSpec {
  readonly typeId: string;
  readonly label: string;
  readonly sides: number;
  /** Radians; vertex angle for i=0. Default `-π/2` is point-top. */
  readonly startAngleRad?: number;
  readonly defaultSize?: number;
  readonly category?: string;
}

/**
 * Regular N-gon inscribed in the node AABB (ellipse when bounds are non-square).
 * Default start angle places a vertex at the top center (point-top).
 */
export function regularPolygonVertices(
  width: number,
  height: number,
  sides: number,
  startAngleRad = -Math.PI / 2,
): Point2[] {
  const cx = width / 2;
  const cy = height / 2;
  const rx = width / 2;
  const ry = height / 2;
  const pts: Point2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = startAngleRad + (i * 2 * Math.PI) / sides;
    pts.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
  }
  return pts;
}

/** Flat-top orientation for even-sided polygons (top edge horizontal). */
export const FLAT_TOP_START_ANGLE = (sides: number): number => -Math.PI / 2 + Math.PI / sides;

function nodeScale(node: { scaleX: number; scaleY: number }) {
  return { scaleX: node.scaleX, scaleY: node.scaleY };
}

export function createRegularPolygonNodeType(spec: RegularPolygonSpec): NodeTypeDefinition {
  const {
    typeId,
    label,
    sides,
    startAngleRad = -Math.PI / 2,
    defaultSize = 100,
    category = "basic",
  } = spec;

  const palette: PaletteItem = { typeId, label, category };

  const verticesFor = (width: number, height: number) =>
    regularPolygonVertices(width, height, sides, startAngleRad);

  return {
    typeId,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? (`${typeId}-placeholder` as NodeRecord["id"]),
        type: typeId,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: defaultSize, height: defaultSize },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: (node, ctx) =>
      adaptivePerimeterPorts(node, ctx?.effectiveGridUnit ?? DEFAULT_GRID_UNIT_PX, {
        outlineRing: verticesFor(node.bounds.width, node.bounds.height),
      }),
    ...polygonOutlineHandlers(verticesFor),
    palette,
    renderers: {
      svg: {
        drawLocal(group, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(node, localCtx.document);
          const radius = getCornerRadius(node);
          const vertices = verticesFor(node.bounds.width, node.bounds.height);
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
          const vertices = verticesFor(node.bounds.width, node.bounds.height);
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

export const PENTAGON_TYPE_ID = "pentagon";
export const HEXAGON_TYPE_ID = "hexagon";
export const OCTAGON_TYPE_ID = "octagon";

export function createPentagonNodeType(): NodeTypeDefinition {
  return createRegularPolygonNodeType({
    typeId: PENTAGON_TYPE_ID,
    label: "Pentagon",
    sides: 5,
  });
}

export function createHexagonNodeType(): NodeTypeDefinition {
  return createRegularPolygonNodeType({
    typeId: HEXAGON_TYPE_ID,
    label: "Hexagon",
    sides: 6,
    startAngleRad: FLAT_TOP_START_ANGLE(6),
  });
}

export function createOctagonNodeType(): NodeTypeDefinition {
  return createRegularPolygonNodeType({
    typeId: OCTAGON_TYPE_ID,
    label: "Octagon",
    sides: 8,
    startAngleRad: FLAT_TOP_START_ANGLE(8),
  });
}
