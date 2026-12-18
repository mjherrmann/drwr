import {
  adaptivePerimeterPorts,
  createNodeRecord,
  DEFAULT_GRID_UNIT_PX,
  ellipseEqualChordRing,
  localChordTargetForUniformScale,
  portOfferSpacing,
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

export const CIRCLE_TYPE_ID = "circle";

const DEFAULT_SIZE = 80;

const palette: PaletteItem = {
  typeId: CIRCLE_TYPE_ID,
  label: "Circle",
  category: "basic",
};

export function createCircleNodeType(): NodeTypeDefinition {
  return {
    typeId: CIRCLE_TYPE_ID,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("circle-placeholder" as NodeRecord["id"]),
        type: CIRCLE_TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: DEFAULT_SIZE, height: DEFAULT_SIZE },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: (node, ctx) => {
      const worldUnit = ctx?.effectiveGridUnit ?? DEFAULT_GRID_UNIT_PX;
      const spacing = portOfferSpacing(worldUnit);
      const chord = localChordTargetForUniformScale(node.scaleX, node.scaleY, spacing);
      return adaptivePerimeterPorts(node, worldUnit, {
        outlineRing: ellipseEqualChordRing(node.bounds.width, node.bounds.height, chord),
        ringIsSampleSet: true,
      });
    },
    palette,
    renderers: {
      svg: {
        drawLocal(group, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(node, localCtx.document);
          const ellipse = group.ownerDocument.createElementNS(SVG_NS, "ellipse");
          ellipse.setAttribute("cx", String(node.bounds.width / 2));
          ellipse.setAttribute("cy", String(node.bounds.height / 2));
          ellipse.setAttribute("rx", String(node.bounds.width / 2));
          ellipse.setAttribute("ry", String(node.bounds.height / 2));
          applySvgShapeStyle(ellipse, node, strokeWidth);
          group.appendChild(ellipse);
          drawSvgNodeLabel(group, node, labelFontSize, labelColor, localCtx.labelEditTarget);
        },
      },
      canvas2d: {
        drawLocal(ctx, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(node, localCtx.document);
          strokeAndFillPath(ctx, node, strokeWidth, () => {
            ctx.beginPath();
            ctx.ellipse(
              node.bounds.width / 2,
              node.bounds.height / 2,
              node.bounds.width / 2,
              node.bounds.height / 2,
              0,
              0,
              Math.PI * 2,
            );
          });
          drawCanvasNodeLabel(ctx, node, labelFontSize, labelColor, localCtx.labelEditTarget);
        },
      },
      json: {
        serialize(node): Record<string, unknown> {
          return { rx: node.bounds.width / 2, ry: node.bounds.height / 2 };
        },
        deserialize(): Partial<NodeRecord> {
          return {};
        },
      },
    },
  };
}
