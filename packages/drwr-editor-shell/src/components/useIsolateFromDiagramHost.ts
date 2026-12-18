import { useEffect } from "react";

/**
 * Diagram InteractionController listens natively on `.diagram-host-inner`.
 * React `onPointerDown` stopPropagation is delegated to the React root and
 * runs *after* that host listener, so empty-canvas select clears the
 * selection before the control click. Native listeners on the element itself
 * stop the bubble before it reaches the host.
 *
 * Do not stop `click` / `dblclick` here: React 17+ delegates those to the app
 * root *above* the host, so stopping them on the panel prevents button
 * `onClick` handlers from firing.
 *
 * Stopping `pointerdown` / `pointerup` also blocks React synthetic pointer
 * handlers on the panel. Features that need drag (e.g. MovableFloatingPanel)
 * must attach *native* listeners on an inner element so they run during bubble
 * before this panel-level stop.
 *
 * Wheel zoom uses a *capture* listener on the host and skips targets under
 * `[data-consume-wheel]`; this hook stamps that attribute and also consumes
 * wheel on the panel so the page does not scroll when the host opts out.
 */
const HOST_POINTER_ISOLATION_EVENTS = [
  "pointerdown",
  "pointerup",
  "mousedown",
  "mouseup",
] as const;

export function useIsolateFromDiagramHost(panelEl: HTMLElement | null): void {
  useEffect(() => {
    if (panelEl === null) return;

    panelEl.setAttribute("data-consume-wheel", "");

    const stop = (event: Event): void => {
      event.stopPropagation();
    };
    const stopWheel = (event: WheelEvent): void => {
      event.preventDefault();
      event.stopPropagation();
    };

    for (const type of HOST_POINTER_ISOLATION_EVENTS) {
      panelEl.addEventListener(type, stop);
    }
    panelEl.addEventListener("wheel", stopWheel, { passive: false });

    return () => {
      panelEl.removeAttribute("data-consume-wheel");
      for (const type of HOST_POINTER_ISOLATION_EVENTS) {
        panelEl.removeEventListener(type, stop);
      }
      panelEl.removeEventListener("wheel", stopWheel);
    };
  }, [panelEl]);
}
