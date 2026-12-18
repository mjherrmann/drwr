/**
 * Compound resize command — updates scale and bounds origin for multiple nodes.
 */

import type { EventBatch } from "../events/eventBatch";
import { eventBatch, nodeMoved, nodeScaled } from "../events/eventPatches";
import { BaseCommand } from "./ExecutionCommand";
import type { NodeResizePose } from "../commands/scale/resizeCommands";
import { requireNodeInDoc } from "../commands/access";
import type { DiagramDocument, NodeId, ScaleAxis } from "../types";

export interface NodeResizeEntry {
  readonly nodeId: NodeId;
  readonly previous: NodeResizePose;
  readonly next: NodeResizePose;
}

export class ResizeNodesCommand extends BaseCommand<"resizeNodes"> {
  readonly kind = "resizeNodes" as const;

  constructor(
    readonly entries: readonly NodeResizeEntry[],
    readonly axis: ScaleAxis,
    readonly label = "Resize nodes",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    return eventBatch(
      this.entries.flatMap((entry) => {
        const node = requireNodeInDoc(doc, entry.nodeId, "ResizeNodesCommand.reduce");
        return [
          nodeScaled(
            entry.nodeId,
            entry.previous.scaleX,
            entry.previous.scaleY,
            entry.next.scaleX,
            entry.next.scaleY,
          ),
          nodeMoved(
            entry.nodeId,
            {
              ...node.bounds,
              x: entry.previous.boundsX,
              y: entry.previous.boundsY,
            },
            {
              ...node.bounds,
              x: entry.next.boundsX,
              y: entry.next.boundsY,
            },
          ),
        ];
      }),
    );
  }

  isNoOp(): boolean {
    return this.entries.every(
      (entry) =>
        entry.previous.scaleX === entry.next.scaleX &&
        entry.previous.scaleY === entry.next.scaleY &&
        entry.previous.boundsX === entry.next.boundsX &&
        entry.previous.boundsY === entry.next.boundsY,
    );
  }
}

export function createResizeNodesCommand(
  entries: readonly NodeResizeEntry[],
  axis: ScaleAxis,
): ResizeNodesCommand {
  return new ResizeNodesCommand(entries, axis);
}
