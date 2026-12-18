/**
 * Marker for commands that carry prior/next selection snapshots.
 *
 * DiagramEngine.execute / undo / redo apply the matching selection after the
 * document mutation so group/ungroup (and similar) restore selection on undo.
 */

import type { SelectionState } from "../engine/types";
import type { ExecutionCommand } from "./types";

/** Prior and next selection paired with a document-mutating command. */
export interface SelectionMutatingCommand {
  readonly previousSelection: SelectionState;
  readonly nextSelection: SelectionState;
}

/** True when the command exposes previous/next SelectionState for engine apply. */
export function isSelectionMutatingCommand(
  command: ExecutionCommand,
): command is ExecutionCommand & SelectionMutatingCommand {
  const candidate = command as ExecutionCommand & Partial<SelectionMutatingCommand>;
  return (
    isSelectionState(candidate.previousSelection) && isSelectionState(candidate.nextSelection)
  );
}

function isSelectionState(value: unknown): value is SelectionState {
  if (value === null || typeof value !== "object") return false;
  const state = value as Partial<SelectionState>;
  return (
    Array.isArray(state.nodeIds) &&
    Array.isArray(state.connectorIds) &&
    Array.isArray(state.groupIds)
  );
}
