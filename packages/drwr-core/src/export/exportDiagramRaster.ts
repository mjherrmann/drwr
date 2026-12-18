/**
 * Offscreen raster export — renders diagram content to a PNG, JPEG, or WebP blob.
 */

import { Canvas2dSurface } from "../render/Canvas2dSurface";
import type { IDiagramEngine } from "../engine/types";
import { prepareExport } from "./prepareExport";
import {
  DEFAULT_EXPORT_PIXEL_RATIO,
  DEFAULT_JPEG_BACKGROUND_COLOR,
  DEFAULT_RASTER_QUALITY,
  type ExportOptions,
  type ExportRasterFormat,
} from "./types";

const RASTER_MIME: Record<ExportRasterFormat, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

function resolveRasterFormat(options: ExportOptions): ExportRasterFormat {
  return options.rasterFormat ?? "png";
}

function resolveBackgroundColor(
  options: ExportOptions,
  format: ExportRasterFormat,
): string | null {
  const configured = options.backgroundColor;
  if (configured != null && configured !== "") {
    return configured;
  }
  // JPEG has no alpha channel — fill white rather than letting the encoder use black.
  if (format === "jpeg") {
    return DEFAULT_JPEG_BACKGROUND_COLOR;
  }
  return null;
}

/**
 * Render the diagram to a raster `Blob` (PNG, JPEG, or WebP) at the configured
 * device pixel ratio.
 */
export function exportDiagramRaster(
  engine: IDiagramEngine,
  options: ExportOptions,
): Promise<Blob> {
  const format = resolveRasterFormat(options);
  const pixelRatio = options.pixelRatio ?? DEFAULT_EXPORT_PIXEL_RATIO;
  const { bounds, scene } = prepareExport(engine, options);

  const width = Math.max(1, Math.ceil(bounds.width * pixelRatio));
  const height = Math.max(1, Math.ceil(bounds.height * pixelRatio));

  // Own the canvas via Canvas2dSurface so resize() and toBlob() target the same
  // element. Injecting an external context previously left the blob canvas at
  // the browser default 300×150 while only the surface's internal canvas was sized.
  const mountContainer = document.createElement("div");
  const surface = new Canvas2dSurface();
  surface.mount(mountContainer);
  surface.resize(width, height);

  const canvas = mountContainer.querySelector("canvas");
  if (canvas === null) {
    surface.unmount();
    return Promise.reject(
      new Error("exportDiagramRaster failed: canvas element was not created by the surface"),
    );
  }
  if (canvas.getContext("2d") === null) {
    surface.unmount();
    return Promise.reject(
      new Error(
        "exportDiagramRaster failed: 2D canvas context is not available in this environment",
      ),
    );
  }

  surface.setViewportTransform({
    panX: -bounds.x * pixelRatio,
    panY: -bounds.y * pixelRatio,
    zoom: pixelRatio,
  });
  surface.renderScene(scene);

  const backgroundColor = resolveBackgroundColor(options, format);
  if (backgroundColor !== null) {
    const context = canvas.getContext("2d");
    if (context === null) {
      surface.unmount();
      return Promise.reject(
        new Error(
          "exportDiagramRaster failed: 2D canvas context is not available in this environment",
        ),
      );
    }
    // Paint behind diagram content so transparent pixels become the fill colour.
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = backgroundColor;
    context.fillRect(0, 0, width, height);
    context.restore();
  }

  const mimeType = RASTER_MIME[format];
  const quality =
    format === "png" ? undefined : (options.quality ?? DEFAULT_RASTER_QUALITY);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        surface.unmount();
        if (blob === null) {
          reject(new Error(`exportDiagramRaster failed: canvas.toBlob returned null for ${format}`));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

/**
 * Render the diagram to a PNG `Blob` at the configured device pixel ratio.
 */
export function exportDiagramPng(
  engine: IDiagramEngine,
  options: ExportOptions,
): Promise<Blob> {
  return exportDiagramRaster(engine, { ...options, rasterFormat: "png" });
}
