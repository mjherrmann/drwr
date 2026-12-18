/**
 * Gesture_Session — coalesces a pointer drag into exactly one Execution_Command.
 *
 * During an active session, tools mutate the Document_Store directly through
 * {@link GestureSession.preview} for live feedback; no history entry is created
 * until {@link GestureSession.commit}. If the gesture is cancelled, the store is
 * restored to the snapshot captured at {@link GestureSession.begin} with no
 * history entry (Requirement 11.5).
 *
 * The session does not push to Command_History itself — `commit(command)` routes
 * the single command through the injected `execute` callback (Diagram_Engine),
 * which owns the stack and event emission.
 */

import type { IDocumentStore } from "../../store";
import type { ExecutionCommand } from "../../history";
import type { ConnectorId, DiagramDocument, NodeId } from "../../types";

export type GesturePreviewListener = (
  kind: GestureKind,
  targetId: NodeId | ConnectorId,
) => void;

export type GestureKind =
  | "moveNode"
  | "moveNodes"
  | "moveWaypoint"
  | "addWaypoint"
  | "rotateNode"
  | "rotateNodes"
  | "scaleNode"
  | "resizeNode"
  | "resizeNodes"
  /** Port-drag connect / endpoint reconnect (claim exclusivity; no store preview). */
  | "connect";

export interface IGestureSession<K extends GestureKind = GestureKind> {
  begin(kind: K, targetId: NodeId | ConnectorId, index?: number): void;
  isActive(): boolean;
  readonly kind: GestureKind | null;
  readonly targetId: NodeId | ConnectorId | null;
  readonly index: number | null;
  preview(mutate: (store: IDocumentStore) => void): void;
  commit(command: ExecutionCommand | null): void;
  cancel(): void;
}

export class GestureSession implements IGestureSession {
  private activeKind: GestureKind | null = null;
  private activeTargetId: NodeId | ConnectorId | null = null;
  private activeIndex: number | null = null;
  private snapshot: DiagramDocument | null = null;

  constructor(
    private readonly store: IDocumentStore,
    private readonly execute: (command: ExecutionCommand) => void,
    private readonly onPreview?: GesturePreviewListener,
  ) {}

  get kind(): GestureKind | null {
    return this.activeKind;
  }

  get targetId(): NodeId | ConnectorId | null {
    return this.activeTargetId;
  }

  get index(): number | null {
    return this.activeIndex;
  }

  isActive(): boolean {
    return this.activeKind !== null;
  }

  begin(kind: GestureKind, targetId: NodeId | ConnectorId, index?: number): void {
    if (this.isActive()) {
      throw new Error(
        `GestureSession.begin('${kind}') failed: a '${this.activeKind}' gesture is already active; commit or cancel it first`,
      );
    }
    this.activeKind = kind;
    this.activeTargetId = targetId;
    this.activeIndex = index ?? null;
    // Document_Store mutations are immutable-style (they replace the document),
    // so keeping the current reference captures the full pre-gesture snapshot.
    this.snapshot = this.store.getDocument() as DiagramDocument;
  }

  preview(mutate: (store: IDocumentStore) => void): void {
    if (!this.isActive()) {
      throw new Error(
        "GestureSession.preview failed: no gesture is active; call begin() before preview()",
      );
    }
    mutate(this.store);
    if (this.onPreview !== undefined && this.activeKind !== null && this.activeTargetId !== null) {
      this.onPreview(this.activeKind, this.activeTargetId);
    }
  }

  commit(command: ExecutionCommand | null): void {
    if (!this.isActive()) {
      throw new Error(
        "GestureSession.commit failed: no gesture is active; call begin() before commit()",
      );
    }
    // A null command (or one whose isNoOp returns true) ends the session with no
    // history entry — e.g. a drag that returns to its start position.
    if (command !== null) {
      this.execute(command);
    }
    this.reset();
  }

  cancel(): void {
    if (!this.isActive()) return;
    if (this.snapshot !== null) {
      this.store.replaceDocument(this.snapshot);
    }
    this.reset();
  }

  private reset(): void {
    this.activeKind = null;
    this.activeTargetId = null;
    this.activeIndex = null;
    this.snapshot = null;
  }
}
