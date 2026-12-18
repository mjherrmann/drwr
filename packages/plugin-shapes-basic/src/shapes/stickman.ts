import {
  adaptivePerimeterPorts,
  createNodeRecord,
  DEFAULT_GRID_UNIT_PX,
  type NodeRecord,
  type NodeTypeDefinition,
  type PaletteItem,
  type Point,
} from "@drwr/core";

import {
  applySvgShapeStyle,
  drawCanvasNodeLabel,
  drawSvgNodeLabel,
  nodeRenderMetrics,
  strokeAndFillPath,
  strokeCanvasShape,
  SVG_NS,
} from "./renderUtils";

export const STICKMAN_TYPE_ID = "stickman";

/** Tall aspect so the figure reads clearly in the palette and on the canvas. */
const DEFAULT_WIDTH = 80;
const DEFAULT_HEIGHT = 120;

const palette: PaletteItem = {
  typeId: STICKMAN_TYPE_ID,
  label: "Stick man",
  category: "basic",
};

/** Local-space landmarks for the stick figure inside the node AABB. */
export interface StickmanLayout {
  readonly headCenter: Point;
  readonly headRadius: number;
  readonly neck: Point;
  readonly pelvis: Point;
  readonly leftHand: Point;
  readonly rightHand: Point;
  readonly leftFoot: Point;
  readonly rightFoot: Point;
}

/** Proportional stick-figure layout in node-local coordinates. */
export function stickmanLayout(width: number, height: number): StickmanLayout {
  const cx = width / 2;
  const pad = Math.min(width, height) * 0.04;
  const headRadius = Math.min(width, height) * 0.14;
  const headCenter = { x: cx, y: pad + headRadius };
  const neck = { x: cx, y: headCenter.y + headRadius };
  const pelvis = { x: cx, y: height * 0.58 };
  const armY = neck.y + (pelvis.y - neck.y) * 0.35;
  const armSpan = width * 0.42;
  return {
    headCenter,
    headRadius,
    neck,
    pelvis,
    leftHand: { x: cx - armSpan, y: armY },
    rightHand: { x: cx + armSpan, y: armY },
    leftFoot: { x: width * 0.18, y: height - pad },
    rightFoot: { x: width * 0.82, y: height - pad },
  };
}

function limbsSvgPath(layout: StickmanLayout): string {
  const { neck, pelvis, leftHand, rightHand, leftFoot, rightFoot } = layout;
  return [
    `M ${neck.x} ${neck.y} L ${pelvis.x} ${pelvis.y}`,
    `M ${leftHand.x} ${leftHand.y} L ${rightHand.x} ${rightHand.y}`,
    `M ${pelvis.x} ${pelvis.y} L ${leftFoot.x} ${leftFoot.y}`,
    `M ${pelvis.x} ${pelvis.y} L ${rightFoot.x} ${rightFoot.y}`,
  ].join(" ");
}

function applySvgStrokeOnly(
  element: SVGElement,
  node: NodeRecord,
  strokeWidth: number,
): void {
  applySvgShapeStyle(element, node, strokeWidth);
  element.setAttribute("fill", "none");
  element.setAttribute("stroke-linecap", "round");
  element.setAttribute("stroke-linejoin", "round");
}

function drawLimbsPath(ctx: CanvasRenderingContext2D, layout: StickmanLayout): void {
  const { neck, pelvis, leftHand, rightHand, leftFoot, rightFoot } = layout;
  ctx.beginPath();
  ctx.moveTo(neck.x, neck.y);
  ctx.lineTo(pelvis.x, pelvis.y);
  ctx.moveTo(leftHand.x, leftHand.y);
  ctx.lineTo(rightHand.x, rightHand.y);
  ctx.moveTo(pelvis.x, pelvis.y);
  ctx.lineTo(leftFoot.x, leftFoot.y);
  ctx.moveTo(pelvis.x, pelvis.y);
  ctx.lineTo(rightFoot.x, rightFoot.y);
}

export function createStickmanNodeType(): NodeTypeDefinition {
  return {
    typeId: STICKMAN_TYPE_ID,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("stickman-placeholder" as NodeRecord["id"]),
        type: STICKMAN_TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: (node, ctx) =>
      adaptivePerimeterPorts(node, ctx?.effectiveGridUnit ?? DEFAULT_GRID_UNIT_PX),
    palette,
    renderers: {
      svg: {
        drawLocal(group, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(
            node,
            localCtx.document,
          );
          const layout = stickmanLayout(node.bounds.width, node.bounds.height);

          const head = group.ownerDocument.createElementNS(SVG_NS, "circle");
          head.setAttribute("cx", String(layout.headCenter.x));
          head.setAttribute("cy", String(layout.headCenter.y));
          head.setAttribute("r", String(layout.headRadius));
          applySvgShapeStyle(head, node, strokeWidth);
          group.appendChild(head);

          const limbs = group.ownerDocument.createElementNS(SVG_NS, "path");
          limbs.setAttribute("d", limbsSvgPath(layout));
          applySvgStrokeOnly(limbs, node, strokeWidth);
          group.appendChild(limbs);

          drawSvgNodeLabel(group, node, labelFontSize, labelColor, localCtx.labelEditTarget);
        },
      },
      canvas2d: {
        drawLocal(ctx, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(
            node,
            localCtx.document,
          );
          const layout = stickmanLayout(node.bounds.width, node.bounds.height);

          strokeAndFillPath(ctx, node, strokeWidth, () => {
            ctx.beginPath();
            ctx.arc(
              layout.headCenter.x,
              layout.headCenter.y,
              layout.headRadius,
              0,
              Math.PI * 2,
            );
          });

          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          drawLimbsPath(ctx, layout);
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
