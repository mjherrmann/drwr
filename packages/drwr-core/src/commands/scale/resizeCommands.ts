/**
 * Resize node command (`resizeNode` kind) — atomically updates scale and bounds
 * origin while preserving intrinsic Base_Bounds dimensions.
 */

import type { EventBatch } from "../../events/eventBatch";
import { eventBatch, nodeMoved, nodeScaled } from "../../events/eventPatches";
import { BaseCommand } from "../../history";
import type { ExecutionCommand } from "../../history";
import { requireNodeInDoc } from "../access";
import type { DiagramDocument, NodeId, ScaleAxis } from "../../types";

export interface NodeResizePose {
  readonly scaleX: number;
  readonly scaleY: number;
  readonly boundsX: number;
  readonly boundsY: number;
}

export class ResizeNodeCommand extends BaseCommand<"resizeNode"> {
  readonly kind = "resizeNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly previous: NodeResizePose,
    readonly next: NodeResizePose,
    readonly axis: ScaleAxis,
    readonly label = "Resize node",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const node = requireNodeInDoc(doc, this.nodeId, "ResizeNodeCommand.reduce");
    const previousBounds = {
      ...node.bounds,
      x: this.previous.boundsX,
      y: this.previous.boundsY,
    };
    const newBounds = {
      ...node.bounds,
      x: this.next.boundsX,
      y: this.next.boundsY,
    };
    return eventBatch([
      nodeScaled(
        this.nodeId,
        this.previous.scaleX,
        this.previous.scaleY,
        this.next.scaleX,
        this.next.scaleY,
      ),
      nodeMoved(this.nodeId, previousBounds, newBounds),
    ]);
  }

  merge(next: ExecutionCommand<"resizeNode">): ExecutionCommand<"resizeNode"> | null {
    const other = next as ResizeNodeCommand;
    if (other.nodeId !== this.nodeId) return null;
    return new ResizeNodeCommand(
      this.nodeId,
      this.previous,
      other.next,
      other.axis,
      this.label,
    );
  }

  isNoOp(): boolean {
    return (
      this.previous.scaleX === this.next.scaleX &&
      this.previous.scaleY === this.next.scaleY &&
      this.previous.boundsX === this.next.boundsX &&
      this.previous.boundsY === this.next.boundsY
    );
  }
}
