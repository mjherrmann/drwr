/**
 * History entry for reduce-path executes: apply/revert only commitBatch
 * forward/inverse — never re-runs Command.reduce (Requirement 6.2).
 * Optionally syncs plugin adapter-owned side maps via `syncAdapterEffects`.
 */

import { commitBatch } from "../events/documentStoreAdapter";
import type { EventBatch } from "../events/eventBatch";
import type { IDocumentStore } from "../store";
import type { SelectionState } from "../engine/types";
import { isSelectionMutatingCommand } from "./SelectionMutatingCommand";
import type { CommandKind, ExecutionCommand } from "./types";

export type AdapterEffectsPhase = "forward" | "inverse";

export interface BatchHistoryCommandOptions {
  readonly kind: CommandKind;
  readonly label?: string;
  readonly forward: EventBatch;
  readonly inverse: EventBatch;
  readonly previousSelection?: SelectionState;
  readonly nextSelection?: SelectionState;
  readonly syncAdapterEffects?: (phase: AdapterEffectsPhase) => void;
}

/**
 * Build an ExecutionCommand whose apply/revert only commit the stored batches.
 * Copies selection snapshots and adapter sync from a source when present.
 */
export function createBatchHistoryCommand(
  source: ExecutionCommand,
  forward: EventBatch,
  inverse: EventBatch,
): ExecutionCommand {
  const options: BatchHistoryCommandOptions = {
    kind: source.kind,
    forward,
    inverse,
    ...(source.label !== undefined ? { label: source.label } : {}),
    ...(source.syncAdapterEffects !== undefined
      ? { syncAdapterEffects: (phase) => source.syncAdapterEffects!(phase) }
      : {}),
  };
  if (isSelectionMutatingCommand(source)) {
    return new BatchHistoryCommand({
      ...options,
      previousSelection: source.previousSelection,
      nextSelection: source.nextSelection,
    });
  }
  return new BatchHistoryCommand(options);
}

export class BatchHistoryCommand implements ExecutionCommand {
  readonly kind: CommandKind;
  readonly label?: string;
  readonly previousSelection?: SelectionState;
  readonly nextSelection?: SelectionState;
  private readonly forward: EventBatch;
  private readonly inverse: EventBatch;
  private readonly adapterSync?: (phase: AdapterEffectsPhase) => void;

  constructor(options: BatchHistoryCommandOptions) {
    this.kind = options.kind;
    if (options.label !== undefined) {
      this.label = options.label;
    }
    this.forward = options.forward;
    this.inverse = options.inverse;
    if (options.previousSelection !== undefined) {
      this.previousSelection = options.previousSelection;
    }
    if (options.nextSelection !== undefined) {
      this.nextSelection = options.nextSelection;
    }
    if (options.syncAdapterEffects !== undefined) {
      this.adapterSync = options.syncAdapterEffects;
    }
  }

  apply(store: IDocumentStore): void {
    this.adapterSync?.("forward");
    commitBatch(store, this.forward);
  }

  revert(store: IDocumentStore): void {
    this.adapterSync?.("inverse");
    commitBatch(store, this.inverse);
  }
}
