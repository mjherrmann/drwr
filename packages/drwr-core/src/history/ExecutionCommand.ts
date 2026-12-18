/**
 * Abstract base for concrete Execution_Command classes.
 *
 * Concrete commands implement `reduce(doc) → EventBatch`. `apply` / `revert` are
 * thin wrappers around `commitBatch` + `invertBatch` for direct call sites;
 * DiagramEngine execute uses the reduce path and pushes a BatchHistoryCommand
 * so undo/redo never re-`reduce`.
 */

import { commitBatch } from "../events/documentStoreAdapter";
import type { EventBatch } from "../events/eventBatch";
import { invertBatch } from "../events/eventProcessor";
import type { IDocumentStore } from "../store";
import type { DiagramDocument } from "../types";
import type { CommandKind, ExecutionCommand } from "./types";

export abstract class BaseCommand<K extends CommandKind> implements ExecutionCommand<K> {
  abstract readonly kind: K;
  /** Pure Command_Reduce: document snapshot → EventBatch (no store mutation). */
  abstract reduce(doc: DiagramDocument): EventBatch;
  /** Optional — adapter-owned Maps outside the document (see ExecutionCommand). */
  syncAdapterEffects?(phase: "forward" | "inverse"): void;

  /** Inverse of the last `apply` on this instance (for direct apply/revert call sites). */
  private cachedInverse: EventBatch | null = null;

  apply(store: IDocumentStore): void {
    const before = store.getDocument();
    const forward = this.reduce(before);
    this.cachedInverse = invertBatch(before, forward);
    this.syncAdapterEffects?.("forward");
    commitBatch(store, forward);
  }

  revert(store: IDocumentStore): void {
    if (this.cachedInverse === null) {
      throw new Error(
        `Command '${this.kind}' revert() requires a prior apply() on this instance`,
      );
    }
    const inverse = this.cachedInverse;
    this.cachedInverse = null;
    this.syncAdapterEffects?.("inverse");
    commitBatch(store, inverse);
  }
}
