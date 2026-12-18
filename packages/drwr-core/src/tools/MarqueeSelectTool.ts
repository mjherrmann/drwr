/**
 * Marquee_Select_Tool — drag on empty canvas to rectangle-select nodes and connectors.
 */

import { POINTER_DRAG_THRESHOLD_PX, SELECT_TOOL_ID } from "../config";
import { isAdditiveModifier } from "../plugins/builtinTools";
import {
  isPointInMultiNodeSelectionBounds,
  mergeSelection,
  promoteLeafHitsToTopLayerUnits,
} from "../selection/selectionUtils";
import {
  markMarqueeConsumed,
  isSelectionBoundsGestureArmed,
} from "./emptyClickState";
import { getViewportZoom } from "./toolUtils";
import { normalizeSelectionRect } from "../viewport/hitTest/rectHitTest";
import { findNearestPortForConnect } from "../viewport/portHitTest";
import type { CanvasTool, ToolContext } from "../plugins/types";
import type { Point } from "../types";

export const MARQUEE_SELECT_TOOL_ID = "marquee-select";

interface MarqueeState {
  readonly pointerId: number;
  readonly startScreen: Point;
  readonly startWorld: Point;
  readonly additive: boolean;
  marqueeActive: boolean;
}

export function createMarqueeSelectTool(): CanvasTool {
  let state: MarqueeState | null = null;

  return {
    id: MARQUEE_SELECT_TOOL_ID,

    onPointerDown(event: PointerEvent, ctx: ToolContext): void {
      if (ctx.engine.pluginHost.toolRegistry.getActiveToolId() !== SELECT_TOOL_ID) return;
      if (event.button !== 0) return;
      if (ctx.engine.gestureSession.isActive()) return;

      const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      if (ctx.hitTest(world) !== null) return;
      if (isSelectionBoundsGestureArmed()) return;

      const doc = ctx.engine.documentStore.getDocument();
      const zoom = getViewportZoom(ctx);
      if (
        isPointInMultiNodeSelectionBounds(
          world,
          ctx.engine.getSelection(),
          doc,
          zoom,
        )
      ) {
        return;
      }

      if (
        findNearestPortForConnect(
          doc,
          ctx.engine.pluginHost.nodeRegistry,
          world,
          zoom,
          {
            spatialIndex: ctx.engine.getSpatialIndex(),
            nodeIndex: ctx.engine.getNodeIndex(),
          },
        ) !== null
      ) {
        return;
      }

      state = {
        pointerId: event.pointerId,
        startScreen: ctx.pointerScreenPoint(event),
        startWorld: world,
        additive: isAdditiveModifier(event, ctx.engine),
        marqueeActive: false,
      };
    },

    onPointerMove(event: PointerEvent, ctx: ToolContext): void {
      if (state === null || event.pointerId !== state.pointerId) return;

      if (ctx.engine.gestureSession.isActive()) {
        ctx.engine.setMarqueeRect(null);
        state = null;
        return;
      }

      const screen = ctx.pointerScreenPoint(event);
      const distance = Math.hypot(
        screen.x - state.startScreen.x,
        screen.y - state.startScreen.y,
      );
      if (!state.marqueeActive && distance <= POINTER_DRAG_THRESHOLD_PX) return;

      state.marqueeActive = true;
      const world = ctx.screenToWorld(screen);
      ctx.engine.setMarqueeRect(normalizeSelectionRect(state.startWorld, world));
    },

    onPointerUp(event: PointerEvent, ctx: ToolContext): void {
      if (state === null || event.pointerId !== state.pointerId) return;

      if (state.marqueeActive) {
        const rect = ctx.engine.getMarqueeRect();
        if (rect !== null) {
          const doc = ctx.engine.documentStore.getDocument();
          const hit = ctx.hitTestRect(rect, doc);
          const next = state.additive
            ? mergeSelection(ctx.engine.getSelection(), hit, doc)
            : promoteLeafHitsToTopLayerUnits(doc, hit);
          ctx.engine.setSelection(next);
        }
        markMarqueeConsumed();
      }

      ctx.engine.setMarqueeRect(null);
      state = null;
    },
  };
}
