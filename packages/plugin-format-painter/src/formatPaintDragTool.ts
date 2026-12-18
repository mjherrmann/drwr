/**
 * Format Paint Drag Tool — drag a marquee rectangle to paste the style clipboard
 * onto all intersected elements in one operation.
 *
 * The tool remains active after a paint-drag for repeated use. Switching to
 * another tool (e.g. select) deactivates it.
 */

import {
  POINTER_DRAG_THRESHOLD_PX,
  normalizeSelectionRect,
  type CanvasTool,
  type Point,
  type ToolContext,
} from "@drwr/core";

import { pasteStyleTo } from "./pasteStyle";
import type { ClipboardHolder } from "./contextMenu";

export const FORMAT_PAINT_DRAG_TOOL_ID = "format-paint-drag";

interface DragState {
  readonly pointerId: number;
  readonly startScreen: Point;
  readonly startWorld: Point;
  marqueeActive: boolean;
}

/**
 * Create the format-paint drag tool.
 *
 * @param clipboardHolder Shared mutable clipboard container
 * @param showToast Optional callback to display a toast message (e.g. when clipboard is empty)
 */
export function createFormatPaintDragTool(
  clipboardHolder: ClipboardHolder,
  showToast?: (message: string) => void,
): CanvasTool {
  let state: DragState | null = null;

  return {
    id: FORMAT_PAINT_DRAG_TOOL_ID,

    activate(_ctx: ToolContext): void {
      state = null;
    },

    deactivate(ctx: ToolContext): void {
      if (state?.marqueeActive) {
        ctx.engine.setMarqueeRect(null);
      }
      state = null;
    },

    onContextMenu(): boolean {
      // Suppress default context menu while in paint mode
      return true;
    },

    onPointerDown(event: PointerEvent, ctx: ToolContext): void {
      if (event.button !== 0) return;

      const screen = ctx.pointerScreenPoint(event);
      const world = ctx.screenToWorld(screen);

      state = {
        pointerId: event.pointerId,
        startScreen: screen,
        startWorld: world,
        marqueeActive: false,
      };
    },

    onPointerMove(event: PointerEvent, ctx: ToolContext): void {
      if (state === null || event.pointerId !== state.pointerId) return;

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

      const endWorld = ctx.screenToWorld(ctx.pointerScreenPoint(event));
      const rect = normalizeSelectionRect(state.startWorld, endWorld);

      // Clear marquee
      ctx.engine.setMarqueeRect(null);
      const wasMarqueeActive = state.marqueeActive;
      state = null;

      // Check clipboard before hit-testing
      if (clipboardHolder.current === null) {
        showToast?.("Copy a style first");
        return;
      }

      if (wasMarqueeActive) {
        // Drag: hit-test rect and paste to all intersected elements
        const doc = ctx.engine.documentStore.getDocument();
        const hits = ctx.hitTestRect(rect, doc);

        if (hits.nodeIds.length === 0 && hits.connectorIds.length === 0) {
          return;
        }

        pasteStyleTo(ctx.engine, hits, clipboardHolder.current);
      } else {
        // Single click: hit-test at point and paste to the element under cursor
        const hit = ctx.hitTest(endWorld);
        if (hit === null) return;

        if (hit.kind === "node") {
          pasteStyleTo(ctx.engine, { nodeIds: [hit.nodeId], connectorIds: [] }, clipboardHolder.current);
        } else {
          pasteStyleTo(ctx.engine, { nodeIds: [], connectorIds: [hit.connectorId] }, clipboardHolder.current);
        }
      }
    },
  };
}
