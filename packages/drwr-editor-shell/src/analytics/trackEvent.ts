/**
 * Thin GA4 event wrapper — soft-fails when gtag is unavailable.
 */

export type ProductEventName =
  | "user_ready"
  | "diagram_created"
  | "shape_added"
  | "selection_tool_used"
  | "default_set"
  | "image_exported"
  | "app_error";

export type TrackEventParams = Record<string, string | number | boolean | undefined>;

/** Send a product event via gtag. Never throws. */
export function trackEvent(
  name: ProductEventName | (string & {}),
  params?: TrackEventParams,
): void {
  try {
    const gtag = typeof window !== "undefined" ? window.gtag : undefined;
    if (typeof gtag !== "function") {
      return;
    }
    if (params === undefined) {
      gtag("event", name);
      return;
    }
    const cleaned: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        cleaned[key] = value;
      }
    }
    gtag("event", name, cleaned);
  } catch {
    // Analytics must never break editor UX.
  }
}
