/**
 * Shared label placement helpers for renderers and Interaction_Controller.
 */

import type { LabelEditTarget } from "../events/eventMap";
import { mapLocalToWorld } from "../geometry";
import type { NodeRegistry } from "../plugins";
import type {
  ConnectorId,
  DiagramDefaults,
  DiagramLabel,
  LabelHorizontalAlign,
  LabelVerticalAlign,
  NodeId,
  NodeRecord,
  Point,
} from "../types";
import { coerceConnectorCrossingMode, FALLBACK_DIAGRAM_DEFAULTS } from "../types";

/**
 * World-space inset from the aligned edge(s) for inside top/left/right/bottom.
 * Convert to Base_Bounds with {@link labelInsetLocal} so resized nodes keep a
 * fixed on-canvas margin instead of scaling the gap with the shape.
 * Tuned to match {@link LABEL_OUTSIDE_GAP_PX} (not the diagram grid unit).
 */
export const LABEL_INSET_PX = 2;

/**
 * Gap between the shape top edge and the bottom of an outside-top (`above`)
 * label block. Independent of {@link LABEL_INSET_PX} so outside and inside
 * spacing can be tuned separately.
 */
export const LABEL_OUTSIDE_GAP_PX = 2;

/**
 * Fraction of fontSize between the em-box top (`textBaseline: "top"` /
 * `dominant-baseline: "text-before-edge"`) and typical Latin sans-serif glyph
 * ink tops. Subtracted from inside-top `startY` so the visible gap to the
 * shape edge matches {@link LABEL_INSET_PX} like the left/right edges.
 */
export const LABEL_TOP_BEARING_RATIO = 0.18;

/** World-space em-top → ink-top gap for optical top alignment. */
export function labelTopBearingPx(fontSize: number): number {
  return Math.max(0, fontSize) * LABEL_TOP_BEARING_RATIO;
}

/** Inside-edge inset in Base_Bounds, compensating for node scale. */
export function labelInsetLocal(node: Pick<NodeRecord, "scaleX" | "scaleY">): {
  readonly x: number;
  readonly y: number;
} {
  const scaleX = Math.abs(node.scaleX) || 1;
  const scaleY = Math.abs(node.scaleY) || 1;
  return {
    x: LABEL_INSET_PX / scaleX,
    y: LABEL_INSET_PX / scaleY,
  };
}

/** Outside-top gap in Base_Bounds, compensating for node scale. */
export function labelOutsideGapLocal(node: Pick<NodeRecord, "scaleY">): number {
  const scaleY = Math.abs(node.scaleY) || 1;
  return LABEL_OUTSIDE_GAP_PX / scaleY;
}

/** Shared canvas / SVG / DOM label typeface so caret and glyphs share metrics. */
export const LABEL_FONT_FAMILY = "sans-serif";
/** @deprecated Use `effectiveDiagramDefaults(doc).labelFontSize` at render time. */
export const LABEL_FONT_SIZE = 12;
/** @deprecated Use `effectiveDiagramDefaults(doc).labelColor` at render time. */
export const LABEL_COLOR = "#111827";

const MIN_STROKE_WIDTH = 0.25;
const MIN_LABEL_FONT_SIZE = 8;
const MIN_LABEL_FONT_WEIGHT = 100;
const MAX_LABEL_FONT_WEIGHT = 900;
/** Default CSS numeric weight when a label omits `fontWeight`. */
export const LABEL_FONT_WEIGHT = 400;

function resolveLabelFontFamilyDefault(value: string | undefined): string {
  const family = (value ?? "").trim();
  return family.length > 0 ? family : FALLBACK_DIAGRAM_DEFAULTS.labelFontFamily;
}

function clampLabelFontWeight(value: number): number {
  if (!Number.isFinite(value)) return LABEL_FONT_WEIGHT;
  return Math.min(MAX_LABEL_FONT_WEIGHT, Math.max(MIN_LABEL_FONT_WEIGHT, Math.round(value)));
}

export function clampDiagramDefaults(defaults: DiagramDefaults): DiagramDefaults {
  const connectorCrossing = coerceConnectorCrossingMode(defaults.connectorCrossing);
  const base: DiagramDefaults = {
    fill: defaults.fill.length > 0 ? defaults.fill : FALLBACK_DIAGRAM_DEFAULTS.fill,
    stroke: defaults.stroke.length > 0 ? defaults.stroke : FALLBACK_DIAGRAM_DEFAULTS.stroke,
    strokeWidth: Math.max(MIN_STROKE_WIDTH, defaults.strokeWidth),
    labelFontSize: Math.max(MIN_LABEL_FONT_SIZE, defaults.labelFontSize),
    labelFontFamily: resolveLabelFontFamilyDefault(defaults.labelFontFamily),
    labelFontWeight: clampLabelFontWeight(
      defaults.labelFontWeight ?? FALLBACK_DIAGRAM_DEFAULTS.labelFontWeight,
    ),
    labelColor: defaults.labelColor.length > 0 ? defaults.labelColor : LABEL_COLOR,
  };
  return connectorCrossing === undefined
    ? base
    : { ...base, connectorCrossing };
}

/** Resolved label font size for a shape (falls back to document defaults). */
export function effectiveLabelFontSize(
  label: DiagramLabel | undefined,
  fallback: number,
): number {
  return label?.fontSize ?? fallback;
}

/** Resolved label text color for a shape (falls back to document defaults). */
export function effectiveLabelColor(
  label: DiagramLabel | undefined,
  fallback: string,
): string {
  return label?.color ?? fallback;
}

/** Resolved CSS font-family for label text (falls back to document defaults). */
export function effectiveLabelFontFamily(
  label: DiagramLabel | undefined,
  fallback: string = LABEL_FONT_FAMILY,
): string {
  const family = label?.fontFamily?.trim();
  return family && family.length > 0 ? family : fallback;
}

/** Resolved CSS numeric font-weight for label text (falls back to document defaults). */
export function effectiveLabelFontWeight(
  label: DiagramLabel | undefined,
  fallback: number = LABEL_FONT_WEIGHT,
): number {
  const weight = label?.fontWeight;
  if (weight === undefined || Number.isNaN(weight)) return clampLabelFontWeight(fallback);
  return clampLabelFontWeight(weight);
}

/** Resolved world-space vertical optical nudge (defaults to `0`). */
export function effectiveLabelVerticalAdjust(label: DiagramLabel | undefined): number {
  const value = label?.verticalAdjust;
  if (value === undefined || Number.isNaN(value)) return 0;
  return value;
}

/** Resolved label text opacity in `[0, 1]` (defaults to fully opaque). */
export function effectiveLabelOpacity(label: DiagramLabel | undefined): number {
  const opacity = label?.opacity;
  if (opacity === undefined || Number.isNaN(opacity)) return 1;
  return Math.min(1, Math.max(0, opacity));
}

/**
 * Local font size that yields `labelFontSize` after a *uniform* node scale.
 * Prefer drawing at world size with {@link labelCounterScale} so non-uniform
 * resize does not squash glyphs.
 */
export function localLabelFontSize(
  labelFontSize: number,
  scaleX: number,
  scaleY: number,
): number {
  const avgScale = (Math.abs(scaleX) + Math.abs(scaleY)) / 2;
  return avgScale > 0 ? labelFontSize / avgScale : labelFontSize;
}

/**
 * Inverse of the node scale applied by Node_Shape_Group. Wrap label drawing in
 * `translate(ax,ay) scale(sx,sy) translate(-ax,-ay)` (world font size) so text
 * keeps aspect when the shape is squashed.
 */
export function labelCounterScale(
  scaleX: number,
  scaleY: number,
): { readonly scaleX: number; readonly scaleY: number } {
  return {
    scaleX: scaleX !== 0 ? 1 / scaleX : 1,
    scaleY: scaleY !== 0 ? 1 / scaleY : 1,
  };
}

/** World-space stroke width for a scaled node local draw. */
export function localStrokeWidth(
  strokeWidth: number,
  scaleX: number,
  scaleY: number,
): number {
  const avgScale = (scaleX + scaleY) / 2;
  return avgScale > 0 ? strokeWidth / avgScale : strokeWidth;
}

export function effectiveHorizontalAlign(label: DiagramLabel | undefined): LabelHorizontalAlign {
  return label?.align ?? "center";
}

export function effectiveVerticalAlign(label: DiagramLabel | undefined): LabelVerticalAlign {
  return label?.verticalAlign ?? "middle";
}

export function isEditingNodeLabel(
  labelEditTarget: LabelEditTarget | null | undefined,
  nodeId: NodeId,
): boolean {
  return labelEditTarget?.kind === "node" && labelEditTarget.nodeId === nodeId;
}

export function isEditingConnectorLabel(
  labelEditTarget: LabelEditTarget | null | undefined,
  connectorId: ConnectorId,
): boolean {
  return labelEditTarget?.kind === "connector" && labelEditTarget.connectorId === connectorId;
}

/** CSS transform matching SVG text-anchor / dominant-baseline for DOM overlays. */
export function labelDomAnchorTransform(
  h: LabelHorizontalAlign,
  v: LabelVerticalAlign,
  rotationDeg = 0,
): string {
  const tx = h === "left" ? "0" : h === "right" ? "-100%" : "-50%";
  // "above" sits outside the top edge: anchor at the gap, content ends at the anchor.
  const ty = v === "top" ? "0" : v === "bottom" || v === "above" ? "-100%" : "-50%";
  const rotate = rotationDeg !== 0 ? ` rotate(${rotationDeg}deg)` : "";
  return `translate(${tx}, ${ty})${rotate}`;
}

/** Label anchor in node-local Base_Bounds space (before node world transform). */
export function nodeLabelLocalAnchor(node: NodeRecord): Point {
  const { width, height } = node.bounds;
  const inset = labelInsetLocal(node);
  const h = effectiveHorizontalAlign(node.label);
  const v = effectiveVerticalAlign(node.label);
  const outside = v === "above";
  let x: number;
  let y: number;
  switch (h) {
    case "left":
      x = outside ? 0 : inset.x;
      break;
    case "right":
      x = outside ? width : width - inset.x;
      break;
    default:
      x = width / 2;
  }
  switch (v) {
    case "above":
      y = -labelOutsideGapLocal(node);
      break;
    case "top":
      y = inset.y;
      break;
    case "bottom":
      y = height - inset.y;
      break;
    default:
      y = height / 2;
  }
  x += node.label.offset?.x ?? 0;
  y += node.label.offset?.y ?? 0;
  y += effectiveLabelVerticalAdjust(node.label);
  return { x, y };
}

export function svgTextAnchor(align: LabelHorizontalAlign): string {
  switch (align) {
    case "left":
      return "start";
    case "right":
      return "end";
    default:
      return "middle";
  }
}

export function svgDominantBaseline(align: LabelVerticalAlign): string {
  switch (align) {
    case "above":
    case "top":
      return "text-before-edge";
    case "bottom":
      return "text-after-edge";
    default:
      return "middle";
  }
}

export function canvasTextAlign(align: LabelHorizontalAlign): CanvasTextAlign {
  switch (align) {
    case "left":
      return "left";
    case "right":
      return "right";
    default:
      return "center";
  }
}

export function canvasTextBaseline(align: LabelVerticalAlign): CanvasTextBaseline {
  switch (align) {
    case "above":
    case "top":
      return "top";
    case "bottom":
      return "bottom";
    default:
      return "middle";
  }
}

/** Map a world point to viewport client coordinates. */
export function worldPointToClient(
  world: Point,
  worldToScreen: (point: Point) => Point,
  containerRect: DOMRect,
): { readonly clientX: number; readonly clientY: number } {
  const screen = worldToScreen(world);
  return {
    clientX: screen.x + containerRect.left,
    clientY: screen.y + containerRect.top,
  };
}

/**
 * Node-local label anchor → world → screen → viewport client coords for DOM overlays.
 */
export function nodeLabelClientAnchor(
  node: NodeRecord,
  _nodeRegistry: NodeRegistry,
  worldToScreen: (point: Point) => Point,
  containerRect: DOMRect,
): { readonly clientX: number; readonly clientY: number } {
  void _nodeRegistry;
  const local = nodeLabelLocalAnchor(node);
  const world = mapLocalToWorld(local, node);
  return worldPointToClient(world, worldToScreen, containerRect);
}
