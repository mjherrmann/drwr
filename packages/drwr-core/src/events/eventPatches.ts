/**
 * Helpers for Command.reduce — build Sync / structure patches without store mutators.
 */

import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDefaults,
  EndpointRef,
  GroupId,
  NodeId,
  NodeRecord,
  Rect,
  SelectionGroupRecord,
} from "../types";
import type { DocumentStructurePatch, EventBatch, EventPatch, SyncEvent } from "./eventBatch";

/** Structural match for history `SceneZIndexEntry` (avoids events↔history import cycle). */
export type SceneZIndexPatchEntry =
  | {
      readonly kind: "node";
      readonly id: NodeId;
      readonly previousZIndex: number;
      readonly newZIndex: number;
    }
  | {
      readonly kind: "connector";
      readonly id: ConnectorId;
      readonly previousZIndex: number;
      readonly newZIndex: number;
    };

export function eventBatch(patches: readonly EventPatch[]): EventBatch {
  return { patches };
}

export function nodeAdded(node: NodeRecord): SyncEvent {
  return { type: "node:added", bus: { nodeId: node.id }, node };
}

export function nodeRemoved(nodeId: NodeId): SyncEvent {
  return { type: "node:removed", bus: { nodeId } };
}

export function nodeMoved(
  nodeId: NodeId,
  previousBounds: Rect,
  newBounds: Rect,
): SyncEvent {
  return {
    type: "node:moved",
    bus: { nodeId, previousBounds, newBounds },
  };
}

export function nodeRotated(
  nodeId: NodeId,
  previousRotation: number,
  newRotation: number,
): SyncEvent {
  return {
    type: "node:rotated",
    bus: { nodeId, previousRotation, newRotation },
  };
}

export function nodeScaled(
  nodeId: NodeId,
  previousScaleX: number,
  previousScaleY: number,
  newScaleX: number,
  newScaleY: number,
): SyncEvent {
  return {
    type: "node:scaled",
    bus: { nodeId, previousScaleX, previousScaleY, newScaleX, newScaleY },
  };
}

export function nodeZChanged(
  nodeId: NodeId,
  previousZIndex: number,
  newZIndex: number,
): SyncEvent {
  return {
    type: "node:zChanged",
    bus: { nodeId, previousZIndex, newZIndex },
  };
}

/** Style / label (and other non-pose) node fields — prefer self-contained `node`. */
export function nodeStyled(node: NodeRecord): SyncEvent {
  return { type: "node:styled", bus: { nodeId: node.id }, node };
}

export function connectorAdded(connector: ConnectorRecord): SyncEvent {
  return {
    type: "connector:added",
    bus: { connectorId: connector.id },
    connector,
  };
}

export function connectorRemoved(connectorId: ConnectorId): SyncEvent {
  return { type: "connector:removed", bus: { connectorId } };
}

export function connectorStyled(connector: ConnectorRecord): SyncEvent {
  return {
    type: "connector:styled",
    bus: { connectorId: connector.id },
    connector,
  };
}

export function connectorZChanged(
  connector: ConnectorRecord,
  previousZIndex: number,
  newZIndex: number,
): SyncEvent {
  return {
    type: "connector:zChanged",
    bus: {
      connectorId: connector.id,
      previousZIndex,
      newZIndex,
    },
    connector,
  };
}

export function connectorRoutingChanged(
  connector: ConnectorRecord,
  previousRouting: ConnectorRecord["routing"],
  newRouting: ConnectorRecord["routing"],
): SyncEvent {
  return {
    type: "connector:routingChanged",
    bus: {
      connectorId: connector.id,
      previousRouting,
      newRouting,
    },
    connector,
  };
}

export function connectorWaypointAdded(
  connector: ConnectorRecord,
  index: number,
): SyncEvent {
  return {
    type: "connector:waypoint:added",
    bus: { connectorId: connector.id, index },
    connector,
  };
}

export function connectorWaypointMoved(
  connector: ConnectorRecord,
  index: number,
): SyncEvent {
  return {
    type: "connector:waypoint:moved",
    bus: { connectorId: connector.id, index },
    connector,
  };
}

export function connectorWaypointRemoved(
  connector: ConnectorRecord,
  index: number,
): SyncEvent {
  return {
    type: "connector:waypoint:removed",
    bus: { connectorId: connector.id, index },
    connector,
  };
}

export function connectorEndpointChanged(
  connector: ConnectorRecord,
  role: "source" | "target",
  previousEndpoint: EndpointRef,
  newEndpoint: EndpointRef,
): Extract<SyncEvent, { type: "connector:endpoint:changed" }> {
  return {
    type: "connector:endpoint:changed",
    bus: {
      connectorId: connector.id,
      role,
      previousEndpoint,
      newEndpoint,
    },
    connector,
  };
}

export function groupAdded(group: SelectionGroupRecord): DocumentStructurePatch {
  return { type: "group:added", group };
}

export function groupRemoved(groupId: GroupId): DocumentStructurePatch {
  return { type: "group:removed", groupId };
}

export function groupUpdated(
  groupId: GroupId,
  patch: Partial<SelectionGroupRecord>,
): DocumentStructurePatch {
  return { type: "group:updated", groupId, patch };
}

export function documentDefaultsChanged(
  defaults: DiagramDefaults,
): DocumentStructurePatch {
  return { type: "document:defaultsChanged", defaults };
}

export function documentCustomColorsChanged(
  customColors: readonly string[],
): DocumentStructurePatch {
  return { type: "document:customColorsChanged", customColors };
}

/** Forward or reverse scene z-index adjustments as Sync patches. */
export function sceneZIndexPatches(
  docNodes: readonly NodeRecord[],
  docConnectors: readonly ConnectorRecord[],
  entries: readonly SceneZIndexPatchEntry[],
  direction: "forward" | "reverse",
): EventPatch[] {
  const patches: EventPatch[] = [];
  for (const entry of entries) {
    const zIndex = direction === "forward" ? entry.newZIndex : entry.previousZIndex;
    const previousZIndex =
      direction === "forward" ? entry.previousZIndex : entry.newZIndex;
    if (entry.kind === "node") {
      const node = docNodes.find((n) => n.id === entry.id);
      if (node === undefined) continue;
      patches.push(nodeZChanged(entry.id, previousZIndex, zIndex));
    } else {
      const connector = docConnectors.find((c) => c.id === entry.id);
      if (connector === undefined) continue;
      patches.push(
        connectorZChanged({ ...connector, zIndex }, previousZIndex, zIndex),
      );
    }
  }
  return patches;
}
