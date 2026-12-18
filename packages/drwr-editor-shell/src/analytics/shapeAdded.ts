/**
 * Fire shape_added for user insertion paths.
 */

import type { IDiagramEngine } from "@drwr/core";

import { trackEvent } from "./trackEvent";

export function resolveShapeCategory(engine: IDiagramEngine, typeId: string): string {
  const def = engine.pluginHost.nodeRegistry.get(typeId);
  const category = def?.palette?.category;
  if (typeof category === "string" && category.length > 0) return category;
  const paletteItem = engine.pluginHost.getPaletteItems().find((item) => item.typeId === typeId);
  const fromPalette = paletteItem?.category;
  return typeof fromPalette === "string" && fromPalette.length > 0 ? fromPalette : "unknown";
}

export function trackShapeAdded(engine: IDiagramEngine, typeId: string): void {
  trackEvent("shape_added", {
    shape_type: typeId,
    shape_category: resolveShapeCategory(engine, typeId),
  });
}
