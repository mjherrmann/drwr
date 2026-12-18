/**
 * Built-in platform tools registered by the Plugin_Host.
 *
 * `select` performs click-to-select via the Hit_Tester supplied on ToolContext.
 * `pan` is a placeholder override — the Viewport_Controller handles right-button
 * drag panning independently; a dedicated pan tool is wired up in a later wave.
 * Diagram plugins register waypoint/connection tools separately.
 */

import { SELECT_TOOL_ID } from "../config";
import {
  isHitInCurrentSelection,
  isPointInMultiNodeSelectionBounds,
  replaceSelectionFromHit,
  toggleInSelection,
} from "../selection/selectionUtils";
import {
  beginEmptyClick,
  isSelectionBoundsGestureArmed,
  resetEmptyClickState,
  shouldClearSelectionOnEmptyClickUp,
} from "../tools/emptyClickState";
import { getViewportZoom } from "../tools/toolUtils";
import { findNearestPortOnNodeForConnect } from "../viewport/portHitTest";
import type { CanvasTool, ToolContext } from "./types";

export { SELECT_TOOL_ID } from "../config";
export const PAN_TOOL_ID = "pan";

/**
 * True when the pointer event requests additive selection (Cmd on macOS, Ctrl
 * elsewhere), or when sticky multi-select is enabled on the engine.
 */
export function isAdditiveModifier(
  event: PointerEvent,
  engine?: { getStickyMultiSelect(): boolean },
): boolean {
  return event.metaKey || event.ctrlKey || engine?.getStickyMultiSelect() === true;
}

export const selectTool: CanvasTool = {
  id: SELECT_TOOL_ID,
  onPointerDown(event: PointerEvent, ctx: ToolContext): void {
    const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
    const hit = ctx.hitTest(world);
    const doc = ctx.engine.documentStore.getDocument();
    const selection = ctx.engine.getSelection();
    const zoom = getViewportZoom(ctx);
    if (hit === null) {
      if (
        isSelectionBoundsGestureArmed() ||
        isPointInMultiNodeSelectionBounds(world, selection, doc, zoom)
      ) {
        resetEmptyClickState();
        return;
      }
      beginEmptyClick(isAdditiveModifier(event, ctx.engine));
      return;
    }
    resetEmptyClickState();
    if (hit.kind === "node") {
      const portHit = findNearestPortOnNodeForConnect(
        doc,
        ctx.engine.pluginHost.nodeRegistry,
        world,
        hit.nodeId,
        zoom,
      );
      if (portHit !== null) return;
      // Preserve multi-unit / group selection so move can start on the next gesture.
      if (
        !isAdditiveModifier(event, ctx.engine) &&
        isHitInCurrentSelection(hit, selection, doc)
      ) {
        const leafCount =
          selection.nodeIds.length +
          selection.connectorIds.length +
          selection.groupIds.length;
        if (leafCount > 1 || selection.groupIds.length > 0) {
          return;
        }
      }
      const next = isAdditiveModifier(event, ctx.engine)
        ? toggleInSelection(selection, hit, doc)
        : replaceSelectionFromHit(hit, doc);
      ctx.engine.setSelection(next);
    } else {
      const next = isAdditiveModifier(event, ctx.engine)
        ? toggleInSelection(ctx.engine.getSelection(), hit, doc)
        : replaceSelectionFromHit(hit, doc);
      ctx.engine.setSelection(next);
    }
  },
  onPointerUp(_event: PointerEvent, ctx: ToolContext): void {
    if (shouldClearSelectionOnEmptyClickUp()) {
      ctx.engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });
    }
    resetEmptyClickState();
  },
};

export const panTool: CanvasTool = {
  id: PAN_TOOL_ID,
};
