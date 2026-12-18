const PANEL_VIEWPORT_MARGIN_PX = 8;
const PANEL_TRIGGER_GAP_PX = 4;

export interface PanelPosition {
  readonly top: number;
  readonly left: number;
}

/** Place the panel below the trigger, flipping left/up so it stays in the viewport. */
export function computePanelPosition(
  trigger: DOMRect,
  panelWidth: number,
  panelHeight: number,
  viewportWidth: number = typeof window !== "undefined" ? window.innerWidth : 0,
  viewportHeight: number = typeof window !== "undefined" ? window.innerHeight : 0,
): PanelPosition {
  const margin = PANEL_VIEWPORT_MARGIN_PX;
  const gap = PANEL_TRIGGER_GAP_PX;

  let left = trigger.left;
  if (left + panelWidth > viewportWidth - margin) {
    left = trigger.right - panelWidth;
  }
  left = Math.max(margin, Math.min(left, viewportWidth - margin - panelWidth));

  let top = trigger.bottom + gap;
  if (top + panelHeight > viewportHeight - margin) {
    top = trigger.top - gap - panelHeight;
  }
  top = Math.max(margin, Math.min(top, viewportHeight - margin - panelHeight));

  return { top, left };
}
