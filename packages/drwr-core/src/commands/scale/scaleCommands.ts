/**
 * Node scale commands (`scaleNode` kind).
 *
 * Scale commands mutate `scaleX` / `scaleY` only — never `bounds.width` /
 * `bounds.height` (Base_Bounds is intrinsic template size at scale 1). The store
 * clamps factors to `[MIN_NODE_SCALE, MAX_NODE_SCALE]` on `updateNode`.
 * `SetNodeScaleCommand` sets absolute factors; `ScaleNodeByCommand` is axis-aware
 * for resize handles. Both merge across an active gesture on the same node
 * (and, for the axis-aware variant, the same axis).
 */

import type { EventBatch } from "../../events/eventBatch";
import { eventBatch, nodeScaled } from "../../events/eventPatches";
import { BaseCommand } from "../../history";
import type { ExecutionCommand } from "../../history";
import type { DiagramDocument, NodeId, ScaleAxis } from "../../types";

export class SetNodeScaleCommand extends BaseCommand<"scaleNode"> {
  readonly kind = "scaleNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly previousScaleX: number,
    readonly previousScaleY: number,
    readonly newScaleX: number,
    readonly newScaleY: number,
    readonly axis?: ScaleAxis,
    readonly label = "Scale node",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([
      nodeScaled(
        this.nodeId,
        this.previousScaleX,
        this.previousScaleY,
        this.newScaleX,
        this.newScaleY,
      ),
    ]);
  }

  merge(next: ExecutionCommand<"scaleNode">): ExecutionCommand<"scaleNode"> | null {
    const other = next as SetNodeScaleCommand;
    if (other.nodeId !== this.nodeId) return null;
    return new SetNodeScaleCommand(
      this.nodeId,
      this.previousScaleX,
      this.previousScaleY,
      other.newScaleX,
      other.newScaleY,
      other.axis,
      this.label,
    );
  }

  isNoOp(): boolean {
    return this.previousScaleX === this.newScaleX && this.previousScaleY === this.newScaleY;
  }
}

export class ScaleNodeByCommand extends BaseCommand<"scaleNode"> {
  readonly kind = "scaleNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly axis: ScaleAxis,
    readonly previousScaleX: number,
    readonly previousScaleY: number,
    readonly newScaleX: number,
    readonly newScaleY: number,
    readonly label = "Scale node",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([
      nodeScaled(
        this.nodeId,
        this.previousScaleX,
        this.previousScaleY,
        this.newScaleX,
        this.newScaleY,
      ),
    ]);
  }

  merge(next: ExecutionCommand<"scaleNode">): ExecutionCommand<"scaleNode"> | null {
    const other = next as ScaleNodeByCommand;
    if (other.nodeId !== this.nodeId || other.axis !== this.axis) return null;
    return new ScaleNodeByCommand(
      this.nodeId,
      this.axis,
      this.previousScaleX,
      this.previousScaleY,
      other.newScaleX,
      other.newScaleY,
      this.label,
    );
  }

  isNoOp(): boolean {
    return this.previousScaleX === this.newScaleX && this.previousScaleY === this.newScaleY;
  }
}
