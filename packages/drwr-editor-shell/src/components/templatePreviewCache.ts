/**
 * In-memory snapshot cache for template placement previews during palette drag.
 * Populated by ShapeToolbar when the catalog loads / changes.
 */

import type { TemplateId, TemplateSnapshot } from "@drwr/core";

const previewById = new Map<string, TemplateSnapshot>();

export function setTemplatePreviewCache(
  entries: readonly { readonly id: TemplateId; readonly snapshot: TemplateSnapshot }[],
): void {
  previewById.clear();
  for (const entry of entries) {
    previewById.set(String(entry.id), entry.snapshot);
  }
}

export function getTemplatePreviewSnapshot(id: TemplateId): TemplateSnapshot | undefined {
  return previewById.get(String(id));
}

/** Drop one entry without clearing the rest (optimistic delete). */
export function removeTemplatePreviewCacheEntry(id: TemplateId): void {
  previewById.delete(String(id));
}
