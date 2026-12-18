/**
 * Node lifecycle and move commands (`addNode`, `removeNode`, `moveNode`).
 *
 * `RemoveNodeCommand` is composite: it deletes the node and removes any
 * connectors that had a port endpoint on it (orphaned connectors are cleaned
 * up) in a single history entry. `MoveNodeCommand` supports gesture merge and
 * no-op suppression.
 */

import {
  connectorEndpointChanged,
  connectorRemoved,
  eventBatch,
  nodeAdded,
  nodeMoved,
  nodeRemoved,
  sceneZIndexPatches,
} from "../events/eventPatches";
import type { EventBatch } from "../events/eventBatch";
import { endpointRefsEqual, rectsEqual } from "../geometry";
import { BaseCommand } from "../history";
import type { ExecutionCommand, RemoveNodeSnapshot, SceneZIndexEntry } from "../history";
import type { DiagramDocument, NodeId, NodeRecord, Rect } from "../types";

export class AddNodeCommand extends BaseCommand<"addNode"> {
  readonly kind = "addNode" as const;

  constructor(
    readonly node: NodeRecord,
    readonly label = "Add node",
    readonly zAdjustments: readonly SceneZIndexEntry[] = [],
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    return eventBatch([
      ...sceneZIndexPatches(doc.nodes, doc.connectors, this.zAdjustments, "forward"),
      nodeAdded(this.node),
    ]);
  }
}

export class RemoveNodeCommand extends BaseCommand<"removeNode"> {
  readonly kind = "removeNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly snapshot: RemoveNodeSnapshot,
    readonly label = "Delete node",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    // Remove attached connectors (orphan cleanup), then remove the node.
    const removeConnectorPatches = this.snapshot.removedConnectors.map((connector) =>
      connectorRemoved(connector.id),
    );
    // Legacy detach patches for backward-compat with old history entries.
    const detachPatches = this.snapshot.detachedConnectors.flatMap(({ previous, next }) => {
      const out = [];
      let working = previous;
      if (!endpointRefsEqual(previous.source, next.source)) {
        working = { ...working, source: next.source };
        out.push(
          connectorEndpointChanged(working, "source", previous.source, next.source),
        );
      }
      if (!endpointRefsEqual(previous.target, next.target)) {
        const prevTarget = working.target;
        working = { ...working, target: next.target };
        out.push(connectorEndpointChanged(working, "target", prevTarget, next.target));
      }
      return out;
    });
    return eventBatch([...removeConnectorPatches, ...detachPatches, nodeRemoved(this.nodeId)]);
  }
}

export class MoveNodeCommand extends BaseCommand<"moveNode"> {
  readonly kind = "moveNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly previousBounds: Rect,
    readonly newBounds: Rect,
    readonly label = "Move node",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([nodeMoved(this.nodeId, this.previousBounds, this.newBounds)]);
  }

  merge(next: ExecutionCommand<"moveNode">): ExecutionCommand<"moveNode"> | null {
    const other = next as MoveNodeCommand;
    if (other.nodeId !== this.nodeId) return null;
    // Fold consecutive moves of the same node into one entry keeping the original
    // start bounds and the latest end bounds.
    return new MoveNodeCommand(this.nodeId, this.previousBounds, other.newBounds, this.label);
  }

  isNoOp(): boolean {
    return rectsEqual(this.previousBounds, this.newBounds);
  }
}
