/**
 * Node rotation commands (`rotateNode` kind).
 *
 * `SetNodeRotationCommand` sets an absolute angle (properties-panel input);
 * `RotateNodeByCommand` records a delta plus the resulting absolute angles
 * (CW/CCW buttons, rotation-handle release). Both normalize to `[0, 360)` and are
 * no-ops when the normalized target equals the previous angle. The store also
 * normalizes on `updateNode`, so `apply`/`revert` stay in range regardless.
 */

import type { EventBatch } from "../../events/eventBatch";
import { eventBatch, nodeRotated } from "../../events/eventPatches";
import { normalizeAngle } from "../../geometry";
import { BaseCommand } from "../../history";
import type { ExecutionCommand } from "../../history";
import type { DiagramDocument, NodeId } from "../../types";

export class SetNodeRotationCommand extends BaseCommand<"rotateNode"> {
  readonly kind = "rotateNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly previousRotation: number,
    readonly newRotation: number,
    readonly label = "Rotate node",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([
      nodeRotated(this.nodeId, this.previousRotation, this.newRotation),
    ]);
  }

  merge(next: ExecutionCommand<"rotateNode">): ExecutionCommand<"rotateNode"> | null {
    const other = next as SetNodeRotationCommand;
    if (other.nodeId !== this.nodeId) return null;
    return new SetNodeRotationCommand(
      this.nodeId,
      this.previousRotation,
      other.newRotation,
      this.label,
    );
  }

  isNoOp(): boolean {
    return normalizeAngle(this.previousRotation) === normalizeAngle(this.newRotation);
  }
}

export class RotateNodeByCommand extends BaseCommand<"rotateNode"> {
  readonly kind = "rotateNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly deltaDeg: number,
    readonly previousRotation: number,
    readonly newRotation: number,
    readonly label = "Rotate node",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([
      nodeRotated(this.nodeId, this.previousRotation, this.newRotation),
    ]);
  }

  merge(next: ExecutionCommand<"rotateNode">): ExecutionCommand<"rotateNode"> | null {
    const other = next as RotateNodeByCommand;
    if (other.nodeId !== this.nodeId) return null;
    return new RotateNodeByCommand(
      this.nodeId,
      this.deltaDeg + other.deltaDeg,
      this.previousRotation,
      other.newRotation,
      this.label,
    );
  }

  isNoOp(): boolean {
    return normalizeAngle(this.previousRotation) === normalizeAngle(this.newRotation);
  }
}
