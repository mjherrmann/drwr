import {
  adaptivePerimeterPorts,
  createNodeRecord,
  DEFAULT_GRID_UNIT_PX,
  localChordTargetForUniformScale,
  portOfferSpacing,
  type NodeRecord,
  type NodeTypeDefinition,
  type PaletteItem,
} from "@drwr/core";

import { cylinderRadii, cylinderSilhouetteRing } from "./cylinderOutline";
import {
  applyCanvasShapeStyle,
  applySvgShapeStyle,
  drawCanvasNodeLabel,
  drawSvgNodeLabel,
  nodeRenderMetrics,
  strokeCanvasShape,
  SVG_NS,
} from "./renderUtils";

export { cylinderRadii } from "./cylinderOutline";

export const CYLINDER_TYPE_ID = "cylinder";

const DEFAULT_WIDTH = 100;
const DEFAULT_HEIGHT = 120;

const palette: PaletteItem = {
  typeId: CYLINDER_TYPE_ID,
  label: "Cylinder",
  category: "basic",
};

function cylinderBodySvgPath(width: number, height: number): string {
  const { rx, ry } = cylinderRadii(width, height);
  return [
    `M 0 ${ry}`,
    `A ${rx} ${ry} 0 1 0 ${width} ${ry}`,
    `L ${width} ${height - ry}`,
    `A ${rx} ${ry} 0 1 1 0 ${height - ry}`,
    "Z",
  ].join(" ");
}

function cylinderOutlineSvgPath(width: number, height: number): string {
  const { rx, ry } = cylinderRadii(width, height);
  return [cylinderBodySvgPath(width, height), `M 0 ${ry}`, `A ${rx} ${ry} 0 1 1 ${width} ${ry}`].join(
    " ",
  );
}

function drawCylinderBodyPath(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const { rx, ry } = cylinderRadii(width, height);
  ctx.beginPath();
  ctx.moveTo(0, ry);
  ctx.ellipse(rx, ry, rx, ry, 0, Math.PI, 0);
  ctx.lineTo(width, height - ry);
  ctx.ellipse(rx, height - ry, rx, ry, 0, 0, Math.PI);
  ctx.closePath();
}

function drawCylinderTopCapPath(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const { rx, ry } = cylinderRadii(width, height);
  ctx.beginPath();
  ctx.ellipse(rx, ry, rx, ry, 0, 0, Math.PI * 2);
}

function drawCylinderOutlinePath(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const { rx, ry } = cylinderRadii(width, height);
  drawCylinderBodyPath(ctx, width, height);
  ctx.moveTo(0, ry);
  ctx.ellipse(rx, ry, rx, ry, 0, Math.PI, 0, true);
}

export function createCylinderNodeType(): NodeTypeDefinition {
  return {
    typeId: CYLINDER_TYPE_ID,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("cylinder-placeholder" as NodeRecord["id"]),
        type: CYLINDER_TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: (node, ctx) => {
      const worldUnit = ctx?.effectiveGridUnit ?? DEFAULT_GRID_UNIT_PX;
      const spacing = portOfferSpacing(worldUnit);
      const chord = localChordTargetForUniformScale(node.scaleX, node.scaleY, spacing);
      return adaptivePerimeterPorts(node, worldUnit, {
        outlineRing: cylinderSilhouetteRing(node.bounds.width, node.bounds.height, chord),
        ringIsSampleSet: true,
      });
    },
    palette,
    renderers: {
      svg: {
        drawLocal(group, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(node, localCtx.document);
          const { width, height } = node.bounds;
          const { rx, ry } = cylinderRadii(width, height);

          const topCap = group.ownerDocument.createElementNS(SVG_NS, "ellipse");
          topCap.setAttribute("cx", String(rx));
          topCap.setAttribute("cy", String(ry));
          topCap.setAttribute("rx", String(rx));
          topCap.setAttribute("ry", String(ry));
          applySvgShapeStyle(topCap, node, strokeWidth);
          topCap.setAttribute("stroke", "none");
          group.appendChild(topCap);

          const path = group.ownerDocument.createElementNS(SVG_NS, "path");
          path.setAttribute("d", cylinderOutlineSvgPath(width, height));
          applySvgShapeStyle(path, node, strokeWidth);
          group.appendChild(path);
          drawSvgNodeLabel(group, node, labelFontSize, labelColor, localCtx.labelEditTarget);
        },
      },
      canvas2d: {
        drawLocal(ctx, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(node, localCtx.document);
          const { width, height } = node.bounds;
          applyCanvasShapeStyle(ctx, node, strokeWidth);
          ctx.globalAlpha = node.style.fillOpacity;
          drawCylinderBodyPath(ctx, width, height);
          ctx.fill();
          drawCylinderTopCapPath(ctx, width, height);
          ctx.fill();
          drawCylinderOutlinePath(ctx, width, height);
          strokeCanvasShape(ctx, node, strokeWidth);
          ctx.globalAlpha = 1;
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
