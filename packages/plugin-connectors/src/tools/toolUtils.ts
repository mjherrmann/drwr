import { type ToolContext } from "@drwr/core";

/** Current viewport zoom from the document store. */
export function getViewportZoom(ctx: ToolContext): number {
  return ctx.engine.documentStore.getDocument().viewport.zoom;
}
