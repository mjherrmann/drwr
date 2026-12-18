/**
 * Visual style value types for nodes, connectors, and labels.
 */

import type { Point } from "./primitives";

/** Fill/stroke style for a node shape. */
export interface ShapeStyle {
  readonly fill: string;
  readonly stroke: string;
  readonly strokeWidth: number;
  /** Dash pattern token (e.g. `"solid"`, `"dashed"`) or a raw dash array string. */
  readonly strokeDasharray: string;
  readonly fillOpacity: number;
  readonly strokeOpacity: number;
}

/** Stroke style for a connector path. */
export interface ConnectorStyle {
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly strokeDasharray: string;
  readonly opacity: number;
}

export type LabelHorizontalAlign = "left" | "center" | "right";
export type LabelVerticalAlign = "above" | "top" | "middle" | "bottom";

const LABEL_HORIZONTAL_ALIGNS = new Set<string>(["left", "center", "right"]);
const LABEL_VERTICAL_ALIGNS = new Set<string>(["above", "top", "middle", "bottom"]);

/** Return a known horizontal align, or `undefined` when absent/invalid. */
export function coerceLabelHorizontalAlign(
  value: unknown,
): LabelHorizontalAlign | undefined {
  return typeof value === "string" && LABEL_HORIZONTAL_ALIGNS.has(value)
    ? (value as LabelHorizontalAlign)
    : undefined;
}

/**
 * Return a known vertical align, `"middle"` when the value is present but
 * unrecognized, or `undefined` when absent.
 */
export function coerceLabelVerticalAlign(value: unknown): LabelVerticalAlign | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string" && LABEL_VERTICAL_ALIGNS.has(value)) {
    return value as LabelVerticalAlign;
  }
  return "middle";
}

/** A text label attached to a node (local space) or connector (path midpoint). */
export interface DiagramLabel {
  readonly text: string;
  /** World-space font size; copied from document defaults at creation. */
  readonly fontSize?: number;
  /** CSS font-family for label text; copied from document defaults at creation. */
  readonly fontFamily?: string;
  /** CSS numeric font-weight; copied from document defaults at creation. */
  readonly fontWeight?: number;
  /**
   * Small world-space vertical nudge (negative = up). Defaults to `0`.
   * Independent of {@link offset} so connector drag and optical adjust do not collide.
   */
  readonly verticalAdjust?: number;
  /** CSS color for label text; copied from document defaults at creation. */
  readonly color?: string;
  /** Label text opacity in `[0, 1]`; defaults to `1` when absent. */
  readonly opacity?: number;
  /** Optional offset from the anchor point (node-local or connector midpoint). */
  readonly offset?: Point;
  /** Node labels only; defaults to `"center"` when absent. */
  readonly align?: LabelHorizontalAlign;
  /** Node labels only; defaults to `"middle"` when absent. */
  readonly verticalAlign?: LabelVerticalAlign;
}
