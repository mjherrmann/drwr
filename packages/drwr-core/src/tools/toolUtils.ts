import { SELECT_TOOL_ID } from "../config";
import type { ToolContext } from "../plugins/types";
import {
  outermostGroupIdForLeaf,
  resolveSelectionLeafNodes,
} from "../selection/selectionUtils";
import type { NodeId, NodeRecord } from "../types";

/** Current viewport zoom from the document store. */
export function getViewportZoom(ctx: ToolContext): number {
  return ctx.engine.documentStore.getDocument().viewport.zoom;
}

/** Returns the sole selected leaf node when select mode has exactly one leaf. */
export function getSingleSelectedNode(ctx: ToolContext): NodeRecord | null {
  if (ctx.engine.pluginHost.toolRegistry.getActiveToolId() !== SELECT_TOOL_ID) return null;
  const leaves = getSelectedNodes(ctx);
  if (leaves.length !== 1) return null;
  return leaves[0]!;
}

/**
 * Returns all selected leaf nodes in selection order, expanding group units
 * via {@link resolveSelectionLeafNodes}.
 */
export function getSelectedNodes(ctx: ToolContext): readonly NodeRecord[] {
  const selection = ctx.engine.getSelection();
  const doc = ctx.engine.documentStore.getDocument();
  return resolveSelectionLeafNodes(selection, doc);
}

/** True when the hit node is part of a multi-leaf selection (incl. group units). */
export function isGroupSelectionDrag(ctx: ToolContext, nodeId: NodeId): boolean {
  const leaves = getSelectedNodes(ctx);
  return leaves.length > 1 && leaves.some((node) => node.id === nodeId);
}

/** Outermost group containing `nodeId`, or null when the leaf is ungrouped. */
export function outermostGroupForNode(ctx: ToolContext, nodeId: NodeId) {
  return outermostGroupIdForLeaf(ctx.engine.documentStore.getDocument(), {
    kind: "node",
    id: nodeId,
  });
}
