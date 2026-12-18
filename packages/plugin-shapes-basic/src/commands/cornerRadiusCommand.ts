/**
 * Corner-radius command for AABB shapes (rectangle, square) — adapter-owned
 * payload with undo support via `reduce` + `syncAdapterEffects`.
 */

import {
  BaseCommand,
  eventBatch,
  nodeStyled,
  type DiagramDocument,
  type EventBatch,
  type IDocumentStore,
  type NodeId,
  type NodeRecord,
} from "@drwr/core";

import { applyCornerRadiusPayload, getCornerRadius } from "../shapes/cornerRadius";

function requireNodeRecord(store: IDocumentStore, nodeId: NodeId, context: string): NodeRecord {
  const node = store.getDocument().nodes.find((n) => n.id === nodeId);
  if (node === undefined) {
    throw new Error(`${context} failed: node '${String(nodeId)}' was not found in the document`);
  }
  return node;
}

function requireNodeInDoc(doc: DiagramDocument, nodeId: NodeId, context: string): NodeRecord {
  const node = doc.nodes.find((n) => n.id === nodeId);
  if (node === undefined) {
    throw new Error(`${context} failed: node '${String(nodeId)}' was not found in the document`);
  }
  return node;
}

function styleTouchPatch(node: NodeRecord, data?: Record<string, unknown>): EventBatch {
  return eventBatch([nodeStyled({ ...node, style: { ...node.style }, ...(data !== undefined ? { data } : {}) })]);
}

export class UpdateRectangleCornerRadiusCommand extends BaseCommand<"styleNode"> {
  readonly kind = "styleNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly previousRadius: number,
    readonly newRadius: number,
    readonly label = "Update corner radius",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const node = requireNodeInDoc(doc, this.nodeId, "UpdateRectangleCornerRadiusCommand.reduce");
    return styleTouchPatch(node, { cornerRadius: this.newRadius });
  }

  syncAdapterEffects(phase: "forward" | "inverse"): void {
    applyCornerRadiusPayload(
      { id: this.nodeId } as NodeRecord,
      { cornerRadius: phase === "forward" ? this.newRadius : this.previousRadius },
    );
  }

  isNoOp(): boolean {
    return this.previousRadius === this.newRadius;
  }
}

export function createUpdateRectangleCornerRadiusCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  newRadius: number,
): UpdateRectangleCornerRadiusCommand {
  const node = requireNodeRecord(store, nodeId, "createUpdateRectangleCornerRadiusCommand");
  return new UpdateRectangleCornerRadiusCommand(
    nodeId,
    getCornerRadius(node),
    Math.max(0, newRadius),
  );
}

type ResolvedCornerRadiusEntry = {
  readonly nodeId: NodeId;
  readonly previousRadius: number;
  readonly newRadius: number;
};

/** Caller-supplied corner-radius patch for {@link createBatchUpdateRectangleCornerRadiusCommand}. */
export type CornerRadiusPatchEntry = {
  readonly nodeId: NodeId;
  readonly newRadius: number;
};

/** Batch corner-radius update — history kind `"styleNodes"`. */
export class BatchUpdateRectangleCornerRadiusCommand extends BaseCommand<"styleNodes"> {
  readonly kind = "styleNodes" as const;

  constructor(
    readonly entries: readonly ResolvedCornerRadiusEntry[],
    readonly label = "Update corner radius",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    return eventBatch(
      this.entries.map((entry) => {
        const node = requireNodeInDoc(
          doc,
          entry.nodeId,
          "BatchUpdateRectangleCornerRadiusCommand.reduce",
        );
        return nodeStyled({ ...node, style: { ...node.style }, data: { cornerRadius: entry.newRadius } });
      }),
    );
  }

  syncAdapterEffects(phase: "forward" | "inverse"): void {
    for (const entry of this.entries) {
      applyCornerRadiusPayload(
        { id: entry.nodeId } as NodeRecord,
        {
          cornerRadius: phase === "forward" ? entry.newRadius : entry.previousRadius,
        },
      );
    }
  }

  isNoOp(): boolean {
    return (
      this.entries.length === 0 ||
      this.entries.every((entry) => entry.previousRadius === entry.newRadius)
    );
  }
}

export function createBatchUpdateRectangleCornerRadiusCommand(
  store: IDocumentStore,
  entries: readonly CornerRadiusPatchEntry[],
): BatchUpdateRectangleCornerRadiusCommand {
  const resolved: ResolvedCornerRadiusEntry[] = entries.map((entry) => {
    const node = requireNodeRecord(
      store,
      entry.nodeId,
      "createBatchUpdateRectangleCornerRadiusCommand",
    );
    return {
      nodeId: entry.nodeId,
      previousRadius: getCornerRadius(node),
      newRadius: Math.max(0, entry.newRadius),
    };
  });
  return new BatchUpdateRectangleCornerRadiusCommand(resolved);
}
