/**
 * Reduce-path command contract.
 *
 * Commands that implement `reduce` are applied via Event_Processor + batch
 * history. `apply`/`revert` on BaseCommand are wrappers for direct call sites;
 * engine undo/redo never re-`reduce`.
 */

import type { EventBatch } from "../events/eventBatch";
import type { DiagramDocument } from "../types";
import type { CommandKind, ExecutionCommand } from "./types";

/** ExecutionCommand that builds an EventBatch from a document snapshot. */
export interface ReduceCommand<K extends CommandKind = CommandKind>
  extends ExecutionCommand<K> {
  reduce(doc: DiagramDocument): EventBatch;
}

/** True when the command exposes a reduce(doc) → EventBatch method. */
export function isReduceCommand(
  command: ExecutionCommand,
): command is ReduceCommand {
  return typeof (command as Partial<ReduceCommand>).reduce === "function";
}
