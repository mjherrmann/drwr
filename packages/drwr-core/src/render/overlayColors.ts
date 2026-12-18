/**
 * Theme-aware overlay chrome colors (selection handles, ports, accents).
 * Prefer CSS custom properties from the host app; fall back by color scheme.
 */

export const OVERLAY_HANDLE_FILL_VAR = "--overlay-handle-fill";
export const OVERLAY_HANDLE_STROKE_VAR = "--overlay-handle-stroke";
export const OVERLAY_SELECTION_STROKE_VAR = "--overlay-selection-stroke";
export const OVERLAY_PORT_STROKE_VAR = "--overlay-port-stroke";
export const OVERLAY_PORT_FILL_VAR = "--overlay-port-fill";
export const OVERLAY_PORT_HIGHLIGHT_VAR = "--overlay-port-highlight";

interface OverlayColorFallbacks {
  readonly light: string;
  readonly dark: string;
}

const FALLBACKS: Record<string, OverlayColorFallbacks> = {
  [OVERLAY_HANDLE_FILL_VAR]: { light: "#e4e4e7", dark: "#52525b" },
  [OVERLAY_HANDLE_STROKE_VAR]: { light: "#3b82f6", dark: "#93c5fd" },
  [OVERLAY_SELECTION_STROKE_VAR]: { light: "#3b82f6", dark: "#93c5fd" },
  [OVERLAY_PORT_STROKE_VAR]: { light: "#52525b", dark: "#e4e4e8" },
  [OVERLAY_PORT_FILL_VAR]: { light: "rgba(82, 82, 91, 0.12)", dark: "rgba(228, 228, 232, 0.22)" },
  [OVERLAY_PORT_HIGHLIGHT_VAR]: { light: "#2563eb", dark: "#60a5fa" },
};

function systemPrefersDark(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

/** Resolved paint value for Canvas 2D (and non-var SVG). */
export function readOverlayColor(cssVar: string): string {
  if (typeof document !== "undefined") {
    const value = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
    if (value !== "") return value;
  }
  const fallback = FALLBACKS[cssVar];
  if (fallback === undefined) return "#64748b";
  return systemPrefersDark() ? fallback.dark : fallback.light;
}

/** `var(--…)` for SVG attributes so paints track the active color scheme. */
export function overlayColorAttr(cssVar: string): string {
  return `var(${cssVar})`;
}
