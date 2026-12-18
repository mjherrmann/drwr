/**
 * Viewport coordinate math: conversion between Screen_Coordinates and
 * World_Coordinates for a pan + uniform-zoom transform (Requirement 5.2).
 *
 *   worldToScreen(p) = p · zoom + pan
 *   screenToWorld(s) = (s − pan) / zoom
 *
 * These are exact inverses for `zoom !== 0`, and are render-backend agnostic.
 */

import type { Point, Rect } from "../types";

export interface ViewportTransform {
  panX: number;
  panY: number;
  zoom: number;
}

export function worldToScreen(world: Point, transform: ViewportTransform): Point {
  return {
    x: world.x * transform.zoom + transform.panX,
    y: world.y * transform.zoom + transform.panY,
  };
}

export function screenToWorld(screen: Point, transform: ViewportTransform): Point {
  return {
    x: (screen.x - transform.panX) / transform.zoom,
    y: (screen.y - transform.panY) / transform.zoom,
  };
}

/** Map a constant screen-pixel size to world units at `zoom` (for zoom-adaptive chrome). */
export function screenSizeToWorld(screenPx: number, zoom: number): number {
  // Treat non-positive zoom as 1 so chrome never explodes if zoom is unset/invalid.
  return screenPx / (zoom > 0 ? zoom : 1);
}

/**
 * Compute the world-space rectangle visible in the current viewport.
 *
 * Derives the Culling_Rect from pan offset, zoom level, and canvas pixel
 * dimensions. Elements outside this rect can be skipped during rendering.
 *
 * Validates: Requirement 1.1
 */
export function computeCullingRect(
  panX: number,
  panY: number,
  zoom: number,
  canvasWidth: number,
  canvasHeight: number,
): Rect {
  const effectiveZoom = zoom > 0 ? zoom : 1;
  return {
    x: -(panX / effectiveZoom) || 0,
    y: -(panY / effectiveZoom) || 0,
    width: canvasWidth / effectiveZoom,
    height: canvasHeight / effectiveZoom,
  };
}
