/**
 * Primitive geometry and enum-like value types shared across the engine.
 *
 * These are plain structural types (no branding) used by records, geometry, and
 * the render backends.
 */

/** A 2D point in either world or local space (context-dependent). */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** An axis-aligned rectangle. For a node this is its Base_Bounds (scale-1 size). */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Axis a scale operation applies to (resize-handle policy). */
export type ScaleAxis = "x" | "y" | "both";

/** Connector routing strategies, in the platform's canonical order. */
export type ConnectorRouting = "straight" | "bezier" | "orthogonal";

/** Arrow-head decoration drawn at a connector endpoint. */
export type ArrowHeadKind = "none" | "triangle" | "diamond" | "circle";

/** Available render backends. */
export type RenderBackendKind = "svg" | "canvas2d";
