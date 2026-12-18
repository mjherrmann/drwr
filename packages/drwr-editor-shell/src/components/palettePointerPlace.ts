/**
 * Touch/pen palette → canvas placement (iPad and other platforms where HTML5
 * DnD from custom `draggable` buttons is unreliable).
 */

import type { IDiagramEngine } from "@drwr/core";

import {
  computePlacementPreview,
  handleShapeDrop,
  setPaletteDragTypeId,
} from "./dropUtils";

/** Screen px before a palette touch becomes a place gesture (vs tap / scroll intent). */
export const PALETTE_PLACE_MOVE_PX = 8;

const PLACING_CLASS = "palette-pointer-placing";

export function findDiagramDropHost(): HTMLElement | null {
  const host = document.querySelector("[data-testid='diagram-drop-host']");
  return host instanceof HTMLElement ? host : null;
}

export function beginPalettePointerPlace(typeId: string): void {
  setPaletteDragTypeId(typeId);
  document.documentElement.classList.add(PLACING_CLASS);
}

export function endPalettePointerPlace(): void {
  document.documentElement.classList.remove(PLACING_CLASS);
  setPaletteDragTypeId(null);
}

export function updatePalettePointerPreview(
  engine: IDiagramEngine,
  typeId: string,
  clientX: number,
  clientY: number,
): void {
  const host = findDiagramDropHost();
  if (host === null) {
    engine.setPlacementPreview(null);
    return;
  }
  engine.setPlacementPreview(
    computePlacementPreview(engine, host, typeId, { clientX, clientY }),
  );
}

export function commitPalettePointerPlace(
  engine: IDiagramEngine,
  typeId: string,
  clientX: number,
  clientY: number,
): Promise<boolean> {
  const host = findDiagramDropHost();
  engine.setPlacementPreview(null);
  if (host === null) return Promise.resolve(false);
  return handleShapeDrop(engine, host, typeId, { clientX, clientY });
}

/** True when this pointer should use the place gesture instead of HTML5 DnD. */
export function usesPalettePointerPlace(pointerType: string): boolean {
  return pointerType === "touch" || pointerType === "pen";
}
