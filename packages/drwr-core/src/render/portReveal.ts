/**
 * Selection-based Touch_Port_Reveal: idle connect affordances for hover or a
 * single selected node (hover wins when present).
 */

import type { SelectionState } from "../engine/types";
import type { ConnectPreviewState } from "../events/eventMap";
import type { NodeId } from "../types";

/** Node whose idle port affordances should show; null when none. */
export function resolvePortRevealNodeId(
  hoveredNodeId: NodeId | null | undefined,
  selection: SelectionState | null | undefined,
): NodeId | null {
  if (hoveredNodeId != null) return hoveredNodeId;
  if (selection !== null && selection !== undefined && selection.nodeIds.length === 1) {
    return selection.nodeIds[0]!;
  }
  return null;
}

/** Whether connect overlay renderers should run this frame. */
export function shouldShowConnectOverlay(
  hoveredNodeId: NodeId | null | undefined,
  selection: SelectionState | null | undefined,
  connectPreview: ConnectPreviewState | null | undefined,
): boolean {
  return (
    resolvePortRevealNodeId(hoveredNodeId, selection) !== null ||
    connectPreview?.phase === "dragging"
  );
}
