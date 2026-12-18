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
  applyCanvasShapeStyle,
  applySvgShapeStyle,
  drawCanvasNodeLabel,
  drawSvgNodeLabel,
  nodeRenderMetrics,
  strokeCanvasShape,
  SVG_NS,
} from "./renderUtils";

export const POSTIT_TYPE_ID = "postit";

const DEFAULT_SIZE = 100;

/** Classic sticky-note yellow (matches soft colour preset). */
const DEFAULT_FILL = "#fde68a";
const DEFAULT_STROKE = "#ca8a04";

const palette: PaletteItem = {
  typeId: POSTIT_TYPE_ID,
  label: "Post-it",
  category: "common",
};

/** Fold size as a fraction of the shorter side, clamped for tiny nodes. */
export function postitFoldSize(width: number, height: number): number {
  const shorter = Math.min(width, height);
  return Math.max(8, Math.min(shorter * 0.22, shorter * 0.35));
}

/** Visible body outline (AABB with bottom-right corner cut for the fold). */
export function postitBodyVertices(width: number, height: number): readonly Point[] {
  const fold = postitFoldSize(width, height);
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height - fold },
    { x: width - fold, y: height },
    { x: 0, y: height },
  ];
}

function bodySvgPath(width: number, height: number): string {
  return (
    postitBodyVertices(width, height)
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
      .join(" ") + " Z"
  );
}

function foldSvgPath(width: number, height: number): string {
  const fold = postitFoldSize(width, height);
  return [
    `M ${width - fold} ${height - fold}`,
    `L ${width} ${height - fold}`,
    `L ${width - fold} ${height}`,
    "Z",
  ].join(" ");
}

function beginBodyPath(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const vertices = postitBodyVertices(width, height);
  ctx.beginPath();
  ctx.moveTo(vertices[0]!.x, vertices[0]!.y);
  for (let i = 1; i < vertices.length; i++) {
    ctx.lineTo(vertices[i]!.x, vertices[i]!.y);
  }
  ctx.closePath();
}

function beginFoldPath(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const fold = postitFoldSize(width, height);
  ctx.beginPath();
  ctx.moveTo(width - fold, height - fold);
  ctx.lineTo(width, height - fold);
  ctx.lineTo(width - fold, height);
  ctx.closePath();
}

/** Darken a `#rgb` / `#rrggbb` fill for the folded corner; fall back to fill. */
export function postitFoldFill(fill: string): string {
  const trimmed = fill.trim().toLowerCase();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  let hex = withHash.slice(1);
  if (/^[0-9a-f]{3}$/.test(hex)) {
    hex = `${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
  }
  if (!/^[0-9a-f]{6}$/.test(hex)) return fill;

  const factor = 0.82;
  const channel = (i: number): string =>
    Math.round(parseInt(hex.slice(i, i + 2), 16) * factor)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(0)}${channel(2)}${channel(4)}`;
}

export function createPostitNodeType(): NodeTypeDefinition {
  return {
    typeId: POSTIT_TYPE_ID,
    useDocumentStyleDefaults: false,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("postit-placeholder" as NodeRecord["id"]),
        type: POSTIT_TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: DEFAULT_SIZE, height: DEFAULT_SIZE },
        style: partial?.style ?? {
          fill: DEFAULT_FILL,
          stroke: DEFAULT_STROKE,
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    // AABB cardinals only (like rectangle) — fold is visual; not a polygon port ring.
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
          const { width, height } = node.bounds;
          const fold = postitFoldSize(width, height);

          const body = group.ownerDocument.createElementNS(SVG_NS, "path");
          body.setAttribute("d", bodySvgPath(width, height));
          applySvgShapeStyle(body, node, strokeWidth);
          group.appendChild(body);

          const flap = group.ownerDocument.createElementNS(SVG_NS, "path");
          flap.setAttribute("d", foldSvgPath(width, height));
          flap.setAttribute("fill", postitFoldFill(node.style.fill));
          flap.setAttribute("stroke", "none");
          flap.setAttribute("fill-opacity", String(node.style.fillOpacity));
          group.appendChild(flap);

          const crease = group.ownerDocument.createElementNS(SVG_NS, "line");
          crease.setAttribute("x1", String(width - fold));
          crease.setAttribute("y1", String(height - fold));
          crease.setAttribute("x2", String(width));
          crease.setAttribute("y2", String(height - fold));
          crease.setAttribute("stroke", node.style.stroke);
          crease.setAttribute("stroke-width", String(strokeWidth));
          crease.setAttribute("stroke-opacity", String(node.style.strokeOpacity * 0.55));
          crease.setAttribute("vector-effect", "non-scaling-stroke");
          group.appendChild(crease);

          drawSvgNodeLabel(group, node, labelFontSize, labelColor, localCtx.labelEditTarget);
        },
      },
      canvas2d: {
        drawLocal(ctx, node, localCtx): void {
          const { strokeWidth, labelFontSize, labelColor } = nodeRenderMetrics(
            node,
            localCtx.document,
          );
          const { width, height } = node.bounds;
          const fold = postitFoldSize(width, height);

          applyCanvasShapeStyle(ctx, node, strokeWidth);
          ctx.globalAlpha = node.style.fillOpacity;
          beginBodyPath(ctx, width, height);
          ctx.fill();

          ctx.fillStyle = postitFoldFill(node.style.fill);
          beginFoldPath(ctx, width, height);
          ctx.fill();

          beginBodyPath(ctx, width, height);
          strokeCanvasShape(ctx, node, strokeWidth);

          ctx.beginPath();
          ctx.moveTo(width - fold, height - fold);
          ctx.lineTo(width, height - fold);
          strokeCanvasShape(ctx, node, strokeWidth, node.style.strokeOpacity * 0.55);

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
