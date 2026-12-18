/**
 * Diagram export — bounds, scope filtering, and offscreen SVG/raster rendering.
 */

export {
  computeExportBounds,
  computeExportBoundsFromDocument,
} from "./computeExportBounds";
export { exportDiagramPng, exportDiagramRaster } from "./exportDiagramRaster";
export { exportDiagramSvg } from "./exportDiagramSvg";
export { resolveExportScope } from "./exportScope";
export type { ExportScopeResult } from "./exportScope";
export { prepareExport } from "./prepareExport";
export type { PreparedExport } from "./prepareExport";
export type {
  ExportBoundsResult,
  ExportOptions,
  ExportRasterFormat,
  ExportScope,
} from "./types";
export {
  DEFAULT_EXPORT_PADDING_PX,
  DEFAULT_EXPORT_PIXEL_RATIO,
  DEFAULT_JPEG_BACKGROUND_COLOR,
  DEFAULT_RASTER_QUALITY,
  EMPTY_EXPORT_BOUNDS,
} from "./types";
