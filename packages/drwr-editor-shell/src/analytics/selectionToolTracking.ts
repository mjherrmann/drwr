/**
 * Track Selection_Tool apply commits without coupling core to GA.
 */

import type { ExecutionCommand, SelectionState, SelectionToolDefinition } from "@drwr/core";
import type { DiagramEngine } from "@drwr/core";

import { trackEvent } from "./trackEvent";

export type SelectionToolTrackMeta = Pick<SelectionToolDefinition, "toolId" | "category">;

export function trackSelectionToolUsed(
  tool: SelectionToolTrackMeta,
  selection: SelectionState,
): void {
  trackEvent("selection_tool_used", {
    tool_id: tool.toolId,
    tool_category: tool.category,
    selected_node_count: selection.nodeIds.length,
    selected_connector_count: selection.connectorIds.length,
  });
}

/**
 * Execute a command from a Selection_Tool UI and track when it actually applies.
 * Skips tracking for null/undefined/no-op commands.
 */
export function executeSelectionToolCommit(
  engine: DiagramEngine,
  tool: SelectionToolTrackMeta,
  selection: SelectionState,
  command: ExecutionCommand | null | undefined,
): void {
  if (command === null || command === undefined) {
    return;
  }
  if (command.isNoOp?.(engine.documentStore) === true) {
    return;
  }
  engine.execute(command);
  trackSelectionToolUsed(tool, selection);
}

/**
 * Run a multi-command Selection_Tool gesture; track once if `apply` returns true.
 */
export function commitSelectionToolGesture(
  tool: SelectionToolTrackMeta,
  selection: SelectionState,
  apply: () => boolean,
): void {
  if (apply()) {
    trackSelectionToolUsed(tool, selection);
  }
}
