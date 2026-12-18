/**
 * Compound delete command — removes all selected nodes, connectors, and
 * Selection_Groups (including nested members of selected group units) in one
 * history entry. Node deletes also remove connectors attached to them
 * (orphan cleanup); standalone line shapes with free endpoints are unaffected.
 */

import { collectAttachedConnectors } from "../commands/detachConnectorEnds";
import { requireConnector, requireNode } from "../commands/access";
import type { EventBatch, SyncEvent } from "../events/eventBatch";
import {
  connectorEndpointChanged,
  connectorRemoved,
  eventBatch,
  groupRemoved,
  nodeRemoved,
} from "../events/eventPatches";
import { endpointRefsEqual } from "../geometry";
import type { SelectionState } from "../engine/types";
import type { NodeRegistry } from "../plugins/types";
import { buildGroupIndex, documentGroups } from "../selection/groupIndex";
import type { IDocumentStore } from "../store";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  GroupId,
  NodeId,
  SelectionGroupRecord,
} from "../types";
import { BaseCommand } from "./ExecutionCommand";
import type { RemoveNodeSnapshot } from "./types";


export interface DeleteSelectionSnapshot {
  readonly nodeSnapshots: readonly RemoveNodeSnapshot[];
  readonly standaloneConnectors: readonly ConnectorRecord[];
  /** Groups removed with the selection (selected units + nested groups). */
  readonly groups: readonly SelectionGroupRecord[];
}

type DeleteClosure = {
  readonly nodeIds: readonly NodeId[];
  readonly connectorIds: readonly ConnectorId[];
  readonly groups: readonly SelectionGroupRecord[];
};

/** Expand top-layer selection (incl. groupIds) to leaf ids + nested group records. */
function collectDeleteClosure(
  store: IDocumentStore,
  selection: SelectionState,
): DeleteClosure {
  const doc = store.getDocument();
  const index = buildGroupIndex(doc);
  const nodeIds = new Set<NodeId>();
  const connectorIds = new Set<ConnectorId>();
  const groupIds = new Set<GroupId>();

  const collectFromGroup = (groupId: GroupId): void => {
    if (groupIds.has(groupId)) return;
    const group = index.byId.get(groupId);
    if (group === undefined) return;
    groupIds.add(groupId);
    for (const ref of group.memberRefs) {
      if (ref.kind === "node") nodeIds.add(ref.id);
      else if (ref.kind === "connector") connectorIds.add(ref.id);
      else collectFromGroup(ref.id);
    }
  };

  for (const id of selection.nodeIds) nodeIds.add(id);
  for (const id of selection.connectorIds) connectorIds.add(id);
  for (const id of selection.groupIds) collectFromGroup(id);

  const groups = documentGroups(doc)
    .filter((group) => groupIds.has(group.id))
    .map((group) => structuredClone(group));

  return {
    nodeIds: [...nodeIds],
    connectorIds: [...connectorIds],
    groups,
  };
}

export class DeleteSelectionCommand extends BaseCommand<"deleteSelection"> {
  readonly kind = "deleteSelection" as const;

  constructor(
    readonly snapshot: DeleteSelectionSnapshot,
    readonly label = "Delete selection",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    // Remove groups first so member deletes do not race pruneEmptyGroups.
    const groupPatches = this.snapshot.groups.map((group) => groupRemoved(group.id));
    const standalonePatches = this.snapshot.standaloneConnectors.map((connector) =>
      connectorRemoved(connector.id),
    );
    // Remove connectors attached to deleted nodes (orphan cleanup).
    const seen = new Set<string>();
    const attachedConnectorPatches = this.snapshot.nodeSnapshots.flatMap((nodeSnapshot) =>
      nodeSnapshot.removedConnectors
        .filter((connector) => {
          if (seen.has(connector.id)) return false;
          seen.add(connector.id);
          return true;
        })
        .map((connector) => connectorRemoved(connector.id)),
    );
    // Legacy detach patches for backward-compat with old history entries.
    const detachPatches = this.snapshot.nodeSnapshots.flatMap((nodeSnapshot) =>
      nodeSnapshot.detachedConnectors.flatMap(({ previous, next }) => {
        const out: Extract<SyncEvent, { type: "connector:endpoint:changed" }>[] = [];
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
      }),
    );
    const seenDetach = new Set<string>();
    const uniqueDetach = detachPatches.filter((patch) => {
      const key = `${patch.bus.connectorId}:${patch.bus.role}`;
      if (seenDetach.has(key)) return false;
      seenDetach.add(key);
      return true;
    });
    const nodePatches = this.snapshot.nodeSnapshots.map((nodeSnapshot) =>
      nodeRemoved(nodeSnapshot.node.id),
    );
    return eventBatch([
      ...groupPatches,
      ...standalonePatches,
      ...attachedConnectorPatches,
      ...uniqueDetach,
      ...nodePatches,
    ]);
  }

  isNoOp(): boolean {
    return (
      this.snapshot.nodeSnapshots.length === 0 &&
      this.snapshot.standaloneConnectors.length === 0 &&
      this.snapshot.groups.length === 0
    );
  }
}

/** Build inverse snapshot for the current selection. */
export function buildDeleteSelectionSnapshot(
  store: IDocumentStore,
  selection: SelectionState,
  _nodeRegistry: NodeRegistry,
): DeleteSelectionSnapshot {
  const closure = collectDeleteClosure(store, selection);
  const removedConnectorIds = new Set(closure.connectorIds);
  const deletedNodeIds = new Set(closure.nodeIds);

  const attachedConnectors = collectAttachedConnectors(
    store,
    deletedNodeIds,
    removedConnectorIds,
  );

  // Attach the full set to the first node snapshot (or empty nodes get none).
  // Each node snapshot still carries its node for restore; removed list is shared via first.
  const nodeSnapshots: RemoveNodeSnapshot[] = closure.nodeIds.map((nodeId, index) => {
    const node = requireNode(store, nodeId, "buildDeleteSelectionSnapshot");
    return {
      node,
      removedConnectors: index === 0 ? attachedConnectors : [],
      detachedConnectors: [],
    };
  });

  const standaloneConnectors = closure.connectorIds.map((id) =>
    requireConnector(store, id, "buildDeleteSelectionSnapshot"),
  );

  return {
    nodeSnapshots,
    standaloneConnectors,
    groups: closure.groups,
  };
}

export function createDeleteSelectionCommand(
  store: IDocumentStore,
  selection: SelectionState,
  nodeRegistry: NodeRegistry,
): DeleteSelectionCommand {
  return new DeleteSelectionCommand(buildDeleteSelectionSnapshot(store, selection, nodeRegistry));
}
