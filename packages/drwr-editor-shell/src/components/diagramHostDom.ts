import { useLayoutEffect, useState } from "react";

/** Inner surface that mounts the SVG/canvas and clips diagram paint. */
export const DIAGRAM_HOST_INNER_SELECTOR = ".diagram-host-inner";

const DIAGRAM_HOST_FALLBACK_SELECTOR = '[data-testid="diagram-host"]';

/** Diagram host element that owns the render surface (and portaled overlays). */
export function getDiagramHostElement(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return (
    document.querySelector<HTMLElement>(DIAGRAM_HOST_INNER_SELECTOR) ??
    document.querySelector<HTMLElement>(DIAGRAM_HOST_FALLBACK_SELECTOR)
  );
}

/** Viewport box of the diagram host, or null when unmounted. */
export function getDiagramHostRect(): DOMRect | null {
  return getDiagramHostElement()?.getBoundingClientRect() ?? null;
}

/**
 * Resolve the diagram host for portaled overlays.
 * Queries the live DOM each render; re-renders once after layout so a sibling
 * DiagramHost committed in the same pass is visible.
 */
export function useDiagramHostElement(): HTMLElement | null {
  const [, setLayoutEpoch] = useState(0);

  useLayoutEffect(() => {
    setLayoutEpoch((epoch) => epoch + 1);
  }, []);

  return getDiagramHostElement();
}
