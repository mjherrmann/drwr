/**
 * Export module types for SVG/raster diagram export.
 */

import type { Rect } from "../types";

/** Whether to export the full diagram or the current selection only. */
export type ExportScope = "full" | "selection";

/** Raster image formats supported by canvas `toBlob`. */
export type ExportRasterFormat = "png" | "jpeg" | "webp";

export interface ExportOptions {
  readonly scope: ExportScope;
  /** Padding around content in world units (default 16). */
  readonly paddingPx?: number;
  /** Raster device pixel ratio (default 2). */
  readonly pixelRatio?: number;
  /**
   * Solid background fill behind the diagram (`#rrggbb`).
   * When omitted or `null`, the export stays transparent (JPEG always fills white).
   */
  readonly backgroundColor?: string | null;
  /** Raster encoding format (default `"png"`). Ignored by SVG export. */
  readonly rasterFormat?: ExportRasterFormat;
  /** JPEG/WebP quality from 0–1 (default 0.92). Ignored for PNG. */
  readonly quality?: number;
}

export interface ExportBoundsResult {
  readonly bounds: Rect;
}

/** Default padding applied around exported content (world units). */
export const DEFAULT_EXPORT_PADDING_PX = 16;

/** Fallback bounds when there is no exportable content. */
export const EMPTY_EXPORT_BOUNDS: Rect = { x: 0, y: 0, width: 100, height: 100 };

/** Default raster pixel ratio. */
export const DEFAULT_EXPORT_PIXEL_RATIO = 2;

/** Default JPEG/WebP encoder quality. */
export const DEFAULT_RASTER_QUALITY = 0.92;

/** Background used when exporting JPEG without an explicit colour. */
export const DEFAULT_JPEG_BACKGROUND_COLOR = "#ffffff";
