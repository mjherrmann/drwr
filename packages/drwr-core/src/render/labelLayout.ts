/**
 * Word-wrap layout for node labels inside Base_Bounds.
 *
 * Layout uses the node's *visual* (scale-adjusted) content box so wrapping
 * matches the on-screen shape; returned anchors are in Base_Bounds for drawing
 * inside Node_Shape_Group with {@link labelCounterScale}.
 *
 * Edge inset (one grid unit) applies only on the aligned side(s). Center / middle
 * use the full visual box so wrapping and centering stay true to the shape.
 */

import { mapLocalToWorld } from "../geometry";
import { worldToScreen, type ViewportTransform } from "../geometry/viewport";
import type {
  DiagramDefaults,
  LabelHorizontalAlign,
  LabelVerticalAlign,
  NodeRecord,
  Point,
} from "../types";
import {
  LABEL_FONT_FAMILY,
  LABEL_FONT_WEIGHT,
  LABEL_INSET_PX,
  LABEL_OUTSIDE_GAP_PX,
  effectiveHorizontalAlign,
  effectiveLabelFontFamily,
  effectiveLabelFontSize,
  effectiveLabelFontWeight,
  effectiveVerticalAlign,
  effectiveLabelVerticalAdjust,
  labelTopBearingPx,
  worldPointToClient,
} from "./labelPlacement";

export const LABEL_LINE_HEIGHT_RATIO = 1.2;

export function labelLineHeight(fontSize: number): number {
  return fontSize * LABEL_LINE_HEIGHT_RATIO;
}

/** World-space padding on each side from the active alignment. */
export function labelEdgePads(
  horizontalAlign: LabelHorizontalAlign,
  verticalAlign: LabelVerticalAlign,
): {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
} {
  // Outside-top sits flush to the shape width (no interior edge inset).
  if (verticalAlign === "above") {
    return { left: 0, right: 0, top: 0, bottom: 0 };
  }
  return {
    left: horizontalAlign === "left" ? LABEL_INSET_PX : 0,
    right: horizontalAlign === "right" ? LABEL_INSET_PX : 0,
    top: verticalAlign === "top" ? LABEL_INSET_PX : 0,
    bottom: verticalAlign === "bottom" ? LABEL_INSET_PX : 0,
  };
}

/** Visual height of a wrapped block (last line is fontSize, not an extra line gap). */
export function labelContentHeight(lineCount: number, fontSize: number): number {
  if (lineCount <= 0) return 0;
  return (lineCount - 1) * labelLineHeight(fontSize) + fontSize;
}

/**
 * Block height using measured last-line ink (from `textBaseline: "top"`), falling
 * back to the em heuristic when metrics are unavailable.
 */
export function labelBlockInkHeight(
  lines: readonly string[],
  fontSize: number,
  measureLineInkHeight: (segment: string) => number,
): number {
  if (lines.length === 0) return 0;
  const last = lines[lines.length - 1]!;
  const lastInk = Math.max(fontSize, measureLineInkHeight(last));
  return (lines.length - 1) * labelLineHeight(fontSize) + lastInk;
}

export function wrapLabelText(
  text: string,
  maxWidth: number,
  measureWidth: (segment: string) => number,
): readonly string[] {
  if (text.length === 0) return [];

  const lines: string[] = [];
  const paragraphs = text.split("\n");

  for (const paragraph of paragraphs) {
    if (paragraph.length === 0) {
      lines.push("");
      continue;
    }

    const words = paragraph.split(/\s+/);
    let currentLine = "";

    for (const word of words) {
      const candidate = currentLine.length > 0 ? `${currentLine} ${word}` : word;
      if (maxWidth <= 0 || measureWidth(candidate) <= maxWidth) {
        currentLine = candidate;
        continue;
      }

      if (currentLine.length > 0) {
        lines.push(currentLine);
        currentLine = "";
      }

      if (maxWidth <= 0 || measureWidth(word) <= maxWidth) {
        currentLine = word;
        continue;
      }

      const broken = breakLongWord(word, maxWidth, measureWidth);
      for (let i = 0; i < broken.length - 1; i++) {
        lines.push(broken[i]!);
      }
      currentLine = broken.at(-1) ?? "";
    }

    if (currentLine.length > 0) {
      lines.push(currentLine);
    }
  }

  return lines;
}

function breakLongWord(
  word: string,
  maxWidth: number,
  measureWidth: (segment: string) => number,
): readonly string[] {
  const parts: string[] = [];
  let chunk = "";

  for (const char of word) {
    const next = chunk + char;
    if (chunk.length > 0 && maxWidth > 0 && measureWidth(next) > maxWidth) {
      parts.push(chunk);
      chunk = char;
    } else {
      chunk = next;
    }
  }

  if (chunk.length > 0) {
    parts.push(chunk);
  }

  return parts.length > 0 ? parts : [word];
}

export interface NodeLabelBlockLayout {
  readonly lines: readonly string[];
  readonly x: number;
  readonly startY: number;
  readonly lineHeight: number;
  readonly contentHeight: number;
  readonly horizontalAlign: LabelHorizontalAlign;
  readonly verticalAlign: LabelVerticalAlign;
  readonly overflowsVertically: boolean;
}

export type LabelLayoutMetrics = {
  readonly measureWidth: (segment: string) => number;
  /**
   * Ink extent below the top baseline for one line (`textBaseline: "top"`).
   * When omitted, outside-top uses the em-box heuristic.
   */
  readonly measureLineInkHeight?: (segment: string) => number;
};

/** Lay out wrapped label lines for world-size typography inside a scaled node. */
export function layoutNodeLabelBlock(
  node: NodeRecord,
  fontSize: number,
  metrics: ((segment: string) => number) | LabelLayoutMetrics,
): NodeLabelBlockLayout {
  const measureWidth = typeof metrics === "function" ? metrics : metrics.measureWidth;
  const measureLineInkHeight =
    typeof metrics === "function" ? undefined : metrics.measureLineInkHeight;

  const { width, height } = node.bounds;
  const scaleX = Math.abs(node.scaleX) || 1;
  const scaleY = Math.abs(node.scaleY) || 1;
  const visualWidth = width * scaleX;
  const visualHeight = height * scaleY;
  const horizontalAlign = effectiveHorizontalAlign(node.label);
  const verticalAlign = effectiveVerticalAlign(node.label);
  const pads = labelEdgePads(horizontalAlign, verticalAlign);
  const maxWidth = Math.max(0, visualWidth - pads.left - pads.right);
  const availableHeight = Math.max(0, visualHeight - pads.top - pads.bottom);
  const lineHeight = labelLineHeight(fontSize);
  const lines = wrapLabelText(node.label.text, maxWidth, measureWidth);
  const emContentHeight = labelContentHeight(lines.length, fontSize);
  const contentHeight =
    verticalAlign === "above" && measureLineInkHeight !== undefined
      ? Math.max(emContentHeight, labelBlockInkHeight(lines, fontSize, measureLineInkHeight))
      : emContentHeight;
  const overflowsVertically =
    verticalAlign === "above" ? false : contentHeight > availableHeight;

  let xVisual: number;
  switch (horizontalAlign) {
    case "left":
      xVisual = pads.left;
      break;
    case "right":
      xVisual = visualWidth - pads.right;
      break;
    default:
      xVisual = visualWidth / 2;
  }

  let startYVisual: number;
  switch (verticalAlign) {
    case "above":
      // Keep the block bottom (ink or em) at LABEL_OUTSIDE_GAP_PX above the shape.
      startYVisual = -LABEL_OUTSIDE_GAP_PX - contentHeight;
      break;
    case "top":
      // Pin the first line so glyph ink (not the em-box top) sits at the inside
      // top inset — matches the left/right edge gap. Extra lines stack downward.
      startYVisual = pads.top - labelTopBearingPx(fontSize);
      break;
    case "bottom":
      startYVisual = visualHeight - pads.bottom - contentHeight;
      break;
    default:
      // Keep middle centering even when the block overflows the shape.
      startYVisual = (visualHeight - contentHeight) / 2;
  }

  return {
    lines,
    x: xVisual / scaleX + (node.label.offset?.x ?? 0),
    startY: startYVisual / scaleY +
      (node.label.offset?.y ?? 0) +
      effectiveLabelVerticalAdjust(node.label) / scaleY,
    lineHeight,
    contentHeight,
    horizontalAlign,
    verticalAlign,
    overflowsVertically,
  };
}

/** Screen-space box for a DOM label editor overlay matching wrapped canvas layout. */
export interface NodeLabelEditorClientBox {
  readonly clientX: number;
  readonly clientY: number;
  readonly width: number;
  readonly contentHeight: number;
  readonly lineHeight: number;
  readonly fontSize: number;
  readonly rotationDeg: number;
  readonly horizontalAlign: LabelHorizontalAlign;
}

/**
 * Local wrap-box for a laid-out node label (Base_Bounds), matching the DOM
 * editor overlay. Height uses world-sized typography converted back to local.
 */
function nodeLabelLocalWrapBox(
  node: NodeRecord,
  layout: NodeLabelBlockLayout,
): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  const scaleX = Math.abs(node.scaleX) || 1;
  const scaleY = Math.abs(node.scaleY) || 1;
  const pads = labelEdgePads(layout.horizontalAlign, layout.verticalAlign);
  const maxWidth = Math.max(0, node.bounds.width * scaleX - pads.left - pads.right);
  return {
    x: pads.left / scaleX + (node.label.offset?.x ?? 0),
    y: layout.startY,
    width: maxWidth / scaleX,
    height: layout.contentHeight / scaleY,
  };
}

/** Map wrapped node label layout to viewport client coordinates for the ghost editor. */
export function nodeLabelEditorClientBox(
  node: NodeRecord,
  labelFontSize: number,
  viewport: ViewportTransform,
  containerRect: Pick<DOMRect, "left" | "top">,
  metrics: ((segment: string) => number) | LabelLayoutMetrics,
): NodeLabelEditorClientBox {
  const layout = layoutNodeLabelBlock(node, labelFontSize, metrics);
  const local = nodeLabelLocalWrapBox(node, layout);
  const world = mapLocalToWorld({ x: local.x, y: local.y }, node);
  const client = worldPointToClient(
    world,
    (point) => worldToScreen(point, viewport),
    containerRect as DOMRect,
  );
  const screenLineHeight = labelLineHeight(labelFontSize) * viewport.zoom;

  return {
    clientX: client.clientX,
    clientY: client.clientY,
    width: local.width * Math.abs(node.scaleX || 1) * viewport.zoom,
    contentHeight: layout.contentHeight * viewport.zoom,
    lineHeight: screenLineHeight,
    fontSize: labelFontSize * viewport.zoom,
    rotationDeg: node.rotation,
    horizontalAlign: layout.horizontalAlign,
  };
}

/**
 * World-space corners of a node's label wrap box (including outside-top).
 * Empty when there is no label text. Used by export bounds so captions are not clipped.
 */
export function nodeLabelWorldPoints(
  node: NodeRecord,
  defaults: Pick<DiagramDefaults, "labelFontSize" | "labelFontFamily" | "labelFontWeight">,
  metrics?: ((segment: string) => number) | LabelLayoutMetrics,
): readonly Point[] {
  if (node.label.text.length === 0) return [];

  const fontSize = effectiveLabelFontSize(node.label, defaults.labelFontSize);
  const fontFamily = effectiveLabelFontFamily(node.label, defaults.labelFontFamily);
  const fontWeight = effectiveLabelFontWeight(node.label, defaults.labelFontWeight);
  const resolvedMetrics =
    metrics ?? createCanvasLabelMetrics(fontSize, fontFamily, fontWeight);
  const layout = layoutNodeLabelBlock(node, fontSize, resolvedMetrics);
  if (layout.lines.length === 0) return [];

  const local = nodeLabelLocalWrapBox(node, layout);
  if (local.width <= 0 && local.height <= 0) return [];

  const corners: readonly Point[] = [
    { x: local.x, y: local.y },
    { x: local.x + local.width, y: local.y },
    { x: local.x + local.width, y: local.y + local.height },
    { x: local.x, y: local.y + local.height },
  ];
  return corners.map((corner) => mapLocalToWorld(corner, node));
}

let sharedMeasureCanvas: HTMLCanvasElement | null = null;

function getSharedMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  try {
    sharedMeasureCanvas ??= document.createElement("canvas");
    return sharedMeasureCanvas.getContext("2d");
  } catch {
    return null;
  }
}

/** CSS `font` shorthand for label measure/draw (`weight size family`). */
export function labelCanvasFont(
  fontSize: number,
  fontFamily: string = LABEL_FONT_FAMILY,
  fontWeight: number = LABEL_FONT_WEIGHT,
): string {
  return `${fontWeight} ${fontSize}px ${fontFamily}`;
}

/** Width + optional ink-height measurers for SVG/DOM layout (no render context). */
export function createCanvasLabelMetrics(
  fontSize: number,
  fontFamily: string = LABEL_FONT_FAMILY,
  fontWeight: number = LABEL_FONT_WEIGHT,
): LabelLayoutMetrics {
  const fallbackWidth = (text: string): number => text.length * fontSize * 0.6;
  const ctx = getSharedMeasureContext();
  const font = labelCanvasFont(fontSize, fontFamily, fontWeight);

  return {
    measureWidth: (text: string): number => {
      if (!ctx) return fallbackWidth(text);
      try {
        ctx.font = font;
        return ctx.measureText(text).width;
      } catch {
        return fallbackWidth(text);
      }
    },
    measureLineInkHeight: (text: string): number => {
      if (!ctx || text.length === 0) return fontSize;
      try {
        ctx.font = font;
        ctx.textBaseline = "top";
        const metrics = ctx.measureText(text);
        const descent = metrics.actualBoundingBoxDescent;
        if (typeof descent === "number" && Number.isFinite(descent) && descent > 0) {
          return descent;
        }
        return fontSize;
      } catch {
        return fontSize;
      }
    },
  };
}

/** Reusable canvas text width measurer for SVG label layout (no render context). */
export function createCanvasTextMeasurer(
  fontSize: number,
  fontFamily: string = LABEL_FONT_FAMILY,
  fontWeight: number = LABEL_FONT_WEIGHT,
): (text: string) => number {
  return createCanvasLabelMetrics(fontSize, fontFamily, fontWeight).measureWidth;
}
