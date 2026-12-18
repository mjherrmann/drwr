/**
 * Compound rotate command — updates rotation and bounds origin for multiple nodes.
 */

import type { EventBatch } from "../events/eventBatch";
import { eventBatch, nodeMoved, nodeRotated } from "../events/eventPatches";
import { normalizeAngle } from "../geometry";
import { BaseCommand } from "./ExecutionCommand";
import { requireNodeInDoc } from "../commands/access";
import type { DiagramDocument, NodeId } from "../types";

export interface NodeRotateEntry {
  readonly nodeId: NodeId;
  readonly previousRotation: number;
  readonly nextRotation: number;
  readonly previousBoundsX: number;
  readonly previousBoundsY: number;
  readonly nextBoundsX: number;
  readonly nextBoundsY: number;
}

export class RotateNodesCommand extends BaseCommand<"rotateNodes"> {
  readonly kind = "rotateNodes" as const;

  constructor(
    readonly entries: readonly NodeRotateEntry[],
    readonly label = "Rotate nodes",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    return eventBatch(
      this.entries.flatMap((entry) => {
        const node = requireNodeInDoc(doc, entry.nodeId, "RotateNodesCommand.reduce");
        return [
          nodeRotated(entry.nodeId, entry.previousRotation, entry.nextRotation),
          nodeMoved(
            entry.nodeId,
            { ...node.bounds, x: entry.previousBoundsX, y: entry.previousBoundsY },
            { ...node.bounds, x: entry.nextBoundsX, y: entry.nextBoundsY },
          ),
        ];
      }),
    );
  }

  isNoOp(): boolean {
    return this.entries.every(
      (entry) =>
        normalizeAngle(entry.previousRotation) === normalizeAngle(entry.nextRotation) &&
        entry.previousBoundsX === entry.nextBoundsX &&
        entry.previousBoundsY === entry.nextBoundsY,
    );
  }
}

export function createRotateNodesCommand(
  entries: readonly NodeRotateEntry[],
): RotateNodesCommand {
  return new RotateNodesCommand(entries);
}
