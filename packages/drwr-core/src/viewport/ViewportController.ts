/**
 * Viewport_Controller — pan and cursor-anchored zoom with persisted document state.
 *
 * Wheel zoom keeps the world point under the cursor fixed on screen. Right-button
 * drag pans in screen space. Zoom is clamped to configured min/max limits.
 */

import { DEFAULT_MAX_ZOOM, DEFAULT_MIN_ZOOM } from "../config";
import type { IDiagramEngine } from "../engine/types";
import { screenToWorld } from "../geometry";
import type { ViewportTransform } from "../geometry";
import type { Point, Rect } from "../types";

export interface ViewportControllerOptions {
  readonly minZoom?: number;
  readonly maxZoom?: number;
  /** Multiplicative factor per wheel notch (default 1.1). */
  readonly wheelZoomFactor?: number;
}

export interface FitWorldRectOptions {
  /** Screen padding around the fitted rect (default 32). */
  readonly paddingPx?: number;
}

export class ViewportController {
  private readonly minZoom: number;
  private readonly maxZoom: number;
  private readonly wheelZoomFactor: number;

  constructor(
    private readonly engine: IDiagramEngine,
    options: ViewportControllerOptions = {},
  ) {
    this.minZoom = options.minZoom ?? DEFAULT_MIN_ZOOM;
    this.maxZoom = options.maxZoom ?? DEFAULT_MAX_ZOOM;
    this.wheelZoomFactor = options.wheelZoomFactor ?? 1.1;
  }

  getTransform(): ViewportTransform {
    const viewport = this.engine.documentStore.getDocument().viewport;
    return { panX: viewport.panX, panY: viewport.panY, zoom: viewport.zoom };
  }

  setPanZoom(panX: number, panY: number, zoom: number): void {
    this.engine.documentStore.updateViewport({
      panX,
      panY,
      zoom: this.clampZoom(zoom),
    });
  }

  /** Cursor-anchored zoom by a multiplicative factor (pinch / shared algebra). */
  zoomAtScreenPoint(screenPoint: Point, factor: number): void {
    const transform = this.getTransform();
    const worldBefore = screenToWorld(screenPoint, transform);
    const newZoom = this.clampZoom(transform.zoom * factor);
    const newPanX = screenPoint.x - worldBefore.x * newZoom;
    const newPanY = screenPoint.y - worldBefore.y * newZoom;
    this.setPanZoom(newPanX, newPanY, newZoom);
  }

  /** Cursor-anchored wheel zoom at a screen-space point. */
  zoomAtWheel(screenPoint: Point, deltaY: number): void {
    if (deltaY === 0) return;
    const factor = deltaY < 0 ? this.wheelZoomFactor : 1 / this.wheelZoomFactor;
    this.zoomAtScreenPoint(screenPoint, factor);
  }

  /** Pan by a screen-space delta (right-button drag). */
  panByScreenDelta(dx: number, dy: number): void {
    const transform = this.getTransform();
    this.setPanZoom(transform.panX + dx, transform.panY + dy, transform.zoom);
  }

  /**
   * Fit a world-space AABB into the host viewport, centered with optional padding.
   * No-op when the rect or host size is empty/non-positive.
   */
  fitWorldRect(
    worldRect: Rect,
    hostWidth: number,
    hostHeight: number,
    options: FitWorldRectOptions = {},
  ): void {
    if (worldRect.width <= 0 || worldRect.height <= 0) return;
    if (!(hostWidth > 0) || !(hostHeight > 0)) return;

    const paddingPx = options.paddingPx ?? 32;
    const availW = Math.max(1, hostWidth - paddingPx * 2);
    const availH = Math.max(1, hostHeight - paddingPx * 2);
    const zoom = this.clampZoom(
      Math.min(availW / worldRect.width, availH / worldRect.height),
    );
    const centerX = worldRect.x + worldRect.width / 2;
    const centerY = worldRect.y + worldRect.height / 2;
    this.centerWorldPointAtZoom({ x: centerX, y: centerY }, hostWidth, hostHeight, zoom);
  }

  /** Place a world point at the screen center at the given zoom. */
  centerWorldPointAtZoom(
    worldPoint: Point,
    hostWidth: number,
    hostHeight: number,
    zoom: number,
  ): void {
    if (!(hostWidth > 0) || !(hostHeight > 0)) return;
    const clampedZoom = this.clampZoom(zoom);
    const panX = hostWidth / 2 - worldPoint.x * clampedZoom;
    const panY = hostHeight / 2 - worldPoint.y * clampedZoom;
    this.setPanZoom(panX, panY, clampedZoom);
  }

  private clampZoom(zoom: number): number {
    return Math.min(this.maxZoom, Math.max(this.minZoom, zoom));
  }
}
