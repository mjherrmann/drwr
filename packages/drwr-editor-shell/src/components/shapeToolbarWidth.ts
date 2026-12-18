/**
 * Persist and clamp the shapes panel width (px).
 */

export const SHAPE_TOOLBAR_WIDTH_STORAGE_KEY = "drwr.shapeToolbarWidth.v1";

/** Default matches CSS `12rem` at a 16px root. */
export const SHAPE_TOOLBAR_DEFAULT_WIDTH_PX = 192;
export const SHAPE_TOOLBAR_MIN_WIDTH_PX = 128;
export const SHAPE_TOOLBAR_MAX_WIDTH_PX = 448;

export function clampShapeToolbarWidth(widthPx: number): number {
  if (!Number.isFinite(widthPx)) return SHAPE_TOOLBAR_DEFAULT_WIDTH_PX;
  return Math.min(
    SHAPE_TOOLBAR_MAX_WIDTH_PX,
    Math.max(SHAPE_TOOLBAR_MIN_WIDTH_PX, Math.round(widthPx)),
  );
}

export function loadShapeToolbarWidth(): number {
  if (typeof localStorage === "undefined") return SHAPE_TOOLBAR_DEFAULT_WIDTH_PX;
  try {
    const raw = localStorage.getItem(SHAPE_TOOLBAR_WIDTH_STORAGE_KEY);
    if (raw === null) return SHAPE_TOOLBAR_DEFAULT_WIDTH_PX;
    return clampShapeToolbarWidth(Number(raw));
  } catch {
    return SHAPE_TOOLBAR_DEFAULT_WIDTH_PX;
  }
}

export function saveShapeToolbarWidth(widthPx: number): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(
      SHAPE_TOOLBAR_WIDTH_STORAGE_KEY,
      String(clampShapeToolbarWidth(widthPx)),
    );
  } catch {
    // Quota / private mode — ignore.
  }
}
