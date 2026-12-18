/**
 * Shared grid-line drawing helpers for SVG and Canvas 2D backends.
 */

import { gridLineRange } from "../geometry";
import { MAJOR_GRID_INTERVAL } from "../config";
import type { GridRenderContext } from "./types";

export interface GridLineStyle {
  readonly stroke: string;
  readonly lineWidth: number;
}

/** Light-mode fallbacks when CSS custom properties are unavailable. */
export const MINOR_GRID_STYLE: GridLineStyle = {
  stroke: "rgba(63, 63, 70, 0.18)",
  lineWidth: 1,
};

export const MAJOR_GRID_STYLE: GridLineStyle = {
  stroke: "rgba(63, 63, 70, 0.32)",
  lineWidth: 1,
};

const MINOR_STROKE_VAR = "var(--grid-minor-stroke)";
const MAJOR_STROKE_VAR = "var(--grid-major-stroke)";

function readCssStroke(varName: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim();
  return value !== "" ? value : fallback;
}

/**
 * Stroke style for a grid line. Prefer CSS custom properties so light/dark
 * canvas backgrounds stay readable; fall back to light-mode greys in tests.
 */
export function gridLineStyle(major: boolean): GridLineStyle {
  return {
    stroke: major
      ? readCssStroke("--grid-major-stroke", MAJOR_GRID_STYLE.stroke)
      : readCssStroke("--grid-minor-stroke", MINOR_GRID_STYLE.stroke),
    lineWidth: 1,
  };
}

/** SVG can keep `var(...)` so lines update if the color scheme changes. */
export function gridLineStrokeAttr(major: boolean): string {
  return major ? MAJOR_STROKE_VAR : MINOR_STROKE_VAR;
}

export interface GridLineSegment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly major: boolean;
}

/**
 * Major lines follow the *visible* minor grid: every `MAJOR_GRID_INTERVAL`
 * display steps. That keeps a consistent 6×6 pattern when zoom adapts spacing
 * (and matches `scaleToMajorGrid`, which uses effective × interval).
 *
 * Using `baseGridUnitPx` + `Math.round` was wrong: when display is finer than
 * base, neighbors of a true major round to the same base index and draw as a
 * thick band of adjacent majors; when display is coarser, majors land every
 * 3 visible cells instead of 6.
 */
function isMajorDisplayLine(coord: number, displayGridUnitPx: number): boolean {
  const displayIndex = Math.round(coord / displayGridUnitPx);
  return displayIndex % MAJOR_GRID_INTERVAL === 0;
}

/** Enumerate vertical and horizontal grid segments inside the visible world bounds. */
export function enumerateGridSegments(ctx: GridRenderContext): readonly GridLineSegment[] {
  const { displayGridUnitPx, visibleWorldBounds: b } = ctx;
  if (displayGridUnitPx <= 0) return [];

  const segments: GridLineSegment[] = [];
  const xLines = gridLineRange(b.x, b.x + b.width, displayGridUnitPx);
  const yLines = gridLineRange(b.y, b.y + b.height, displayGridUnitPx);
  const y0 = b.y;
  const y1 = b.y + b.height;
  const x0 = b.x;
  const x1 = b.x + b.width;

  for (const x of xLines) {
    segments.push({
      x1: x,
      y1: y0,
      x2: x,
      y2: y1,
      major: isMajorDisplayLine(x, displayGridUnitPx),
    });
  }
  for (const y of yLines) {
    segments.push({
      x1: x0,
      y1: y,
      x2: x1,
      y2: y,
      major: isMajorDisplayLine(y, displayGridUnitPx),
    });
  }
  return segments;
}
