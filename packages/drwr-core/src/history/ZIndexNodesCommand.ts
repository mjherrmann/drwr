/**
 * Compound z-index command — reorders multiple nodes in one history entry.
 */

import type { EventBatch } from "../events/eventBatch";
import { eventBatch, nodeZChanged } from "../events/eventPatches";
import { BaseCommand } from "./ExecutionCommand";
import type { DiagramDocument, NodeId } from "../types";

export interface ZIndexEntry {
  readonly nodeId: NodeId;
  readonly previousZIndex: number;
  readonly newZIndex: number;
}

export class ZIndexNodesCommand extends BaseCommand<"zIndexNodes"> {
  readonly kind = "zIndexNodes" as const;

  constructor(
    readonly entries: readonly ZIndexEntry[],
    readonly label = "Change order",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch(
      this.entries.map((entry) =>
        nodeZChanged(entry.nodeId, entry.previousZIndex, entry.newZIndex),
      ),
    );
  }

  isNoOp(): boolean {
    return this.entries.every(
      (entry) => entry.previousZIndex === entry.newZIndex,
    );
  }
}

export function createZIndexNodesCommand(
  entries: readonly ZIndexEntry[],
): ZIndexNodesCommand | null {
  const active = entries.filter(
    (entry) => entry.previousZIndex !== entry.newZIndex,
  );
  if (active.length === 0) return null;
  return new ZIndexNodesCommand(active);
}
