/**
 * Place a template instance: clone snapshot members + outer templateInstance group.
 */

import { maxDocumentZIndex } from "../commands/documentZIndex";
import type { SelectionClipboardNodeEntry } from "../clipboard/types";
import type { EventBatch } from "../events/eventBatch";
import {
  connectorAdded,
  eventBatch,
  groupAdded,
  nodeAdded,
} from "../events/eventPatches";
import type { SelectionState } from "../engine/types";
import { selectionUnionAabb } from "../geometry/alignDistribute";
import { freeEndpoint, isFreeEndpoint, isPortEndpoint, portEndpoint } from "../geometry/endpoints";
import type { TemplateDefinition } from "../persistence/templates/types";
import type { NodeRegistry } from "../plugins/types";
import type { IDocumentStore } from "../store";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  EndpointRef,
  GroupId,
  GroupMemberRef,
  NodeId,
  NodeRecord,
  Point,
  SelectionGroupRecord,
} from "../types";
import { BaseCommand } from "./ExecutionCommand";
import type { SelectionMutatingCommand } from "./SelectionMutatingCommand";

function asAdapterRecord(payload: unknown): Record<string, unknown> {
  if (typeof payload === "object" && payload !== null && !Array.isArray(payload)) {
    return payload as Record<string, unknown>;
  }
  return {};
}

function rebindAdapterPayload(
  nodeRegistry: NodeRegistry,
  entry: SelectionClipboardNodeEntry,
  cloneId: NodeId,
): void {
  const def = nodeRegistry.get(entry.node.type);
  if (def === undefined) return;
  def.renderers.json.deserialize(asAdapterRecord(entry.adapterPayload), {
    nodeId: String(cloneId),
  });
}

function offsetWaypoints(waypoints: readonly Point[], offset: Point): readonly Point[] {
  return waypoints.map((point) => ({
    x: point.x + offset.x,
    y: point.y + offset.y,
  }));
}

function remapMemberRef(
  ref: GroupMemberRef,
  nodeMap: ReadonlyMap<NodeId, NodeId>,
  connectorMap: ReadonlyMap<ConnectorId, ConnectorId>,
  groupMap: ReadonlyMap<GroupId, GroupId>,
): GroupMemberRef | null {
  if (ref.kind === "node") {
    const id = nodeMap.get(ref.id);
    return id === undefined ? null : { kind: "node", id };
  }
  if (ref.kind === "connector") {
    const id = connectorMap.get(ref.id);
    return id === undefined ? null : { kind: "connector", id };
  }
  const id = groupMap.get(ref.id);
  return id === undefined ? null : { kind: "group", id };
}

export class PlaceTemplateCommand
  extends BaseCommand<"placeTemplate">
  implements SelectionMutatingCommand
{
  readonly kind = "placeTemplate" as const;

  constructor(
    readonly nodes: readonly NodeRecord[],
    readonly connectors: readonly ConnectorRecord[],
    readonly groups: readonly SelectionGroupRecord[],
    readonly instanceGroup: SelectionGroupRecord,
    readonly previousSelection: SelectionState,
    readonly nextSelection: SelectionState,
    readonly label = "Place template",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([
      ...this.nodes.map((node) => nodeAdded(node)),
      ...this.connectors.map((connector) => connectorAdded(connector)),
      ...this.groups.map((group) => groupAdded(group)),
      groupAdded(this.instanceGroup),
    ]);
  }

  isNoOp(): boolean {
    return this.nodes.length === 0 && this.connectors.length === 0;
  }
}

export interface CreatePlaceTemplateCommandArgs {
  readonly nodeRegistry: NodeRegistry;
  readonly store: IDocumentStore;
  readonly definition: TemplateDefinition;
  readonly anchor: Point;
  readonly previousSelection: SelectionState;
}

/**
 * Build a place command that inserts remapped snapshot content centered on `anchor`.
 * Returns `null` when the snapshot has nothing placeable.
 */
export function createPlaceTemplateCommand(
  args: CreatePlaceTemplateCommandArgs,
): PlaceTemplateCommand | null {
  const { nodeRegistry, store, definition, anchor, previousSelection } = args;
  const { snapshot } = definition;
  if (snapshot.nodes.length === 0 && snapshot.connectors.length === 0) {
    return null;
  }

  const snapshotNodes = snapshot.nodes.map((entry) => entry.node);
  const aabb = selectionUnionAabb(snapshotNodes);
  const offset: Point =
    aabb === null
      ? { x: anchor.x, y: anchor.y }
      : {
          x: anchor.x - (aabb.x + aabb.width / 2),
          y: anchor.y - (aabb.y + aabb.height / 2),
        };

  const nodeMap = new Map<NodeId, NodeId>();
  const connectorMap = new Map<ConnectorId, ConnectorId>();
  const groupMap = new Map<GroupId, GroupId>();

  for (const entry of snapshot.nodes) {
    nodeMap.set(entry.node.id, store.createNodeId());
  }
  for (const connector of snapshot.connectors) {
    connectorMap.set(connector.id, store.createConnectorId());
  }
  for (const group of snapshot.groups) {
    groupMap.set(group.id, store.createGroupId());
  }

  let nextZ = maxDocumentZIndex(store);
  const nodes: NodeRecord[] = [];
  for (const entry of snapshot.nodes) {
    const cloneId = nodeMap.get(entry.node.id);
    if (cloneId === undefined) continue;
    nextZ += 1;
    const source = entry.node;
    const clone: NodeRecord = {
      ...source,
      id: cloneId,
      bounds: {
        ...source.bounds,
        x: source.bounds.x + offset.x,
        y: source.bounds.y + offset.y,
      },
      zIndex: nextZ,
      style: { ...source.style },
      label: { ...source.label },
    };
    rebindAdapterPayload(nodeRegistry, entry, cloneId);
    nodes.push(clone);
  }

  const connectors: ConnectorRecord[] = [];
  for (const connector of snapshot.connectors) {
    const cloneId = connectorMap.get(connector.id);
    if (cloneId === undefined) continue;
    const remapEnd = (endpoint: EndpointRef): EndpointRef | null => {
      if (isFreeEndpoint(endpoint)) {
        return freeEndpoint({
          x: endpoint.position.x + offset.x,
          y: endpoint.position.y + offset.y,
        });
      }
      if (!isPortEndpoint(endpoint)) return null;
      const sourceNodeId = nodeMap.get(endpoint.nodeId);
      if (sourceNodeId === undefined) return null;
      return portEndpoint(sourceNodeId, endpoint.portId);
    };
    const source = remapEnd(connector.source);
    const target = remapEnd(connector.target);
    if (source === null || target === null) continue;
    nextZ += 1;
    connectors.push({
      ...connector,
      id: cloneId,
      source,
      target,
      waypoints: offsetWaypoints(connector.waypoints, offset),
      zIndex: nextZ,
      style: { ...connector.style },
      ...(connector.label !== undefined ? { label: { ...connector.label } } : {}),
    });
  }

  if (nodes.length === 0 && connectors.length === 0) {
    return null;
  }

  const groups: SelectionGroupRecord[] = [];
  for (const group of snapshot.groups) {
    const cloneId = groupMap.get(group.id);
    if (cloneId === undefined) continue;
    const memberRefs: GroupMemberRef[] = [];
    for (const ref of group.memberRefs) {
      const remapped = remapMemberRef(ref, nodeMap, connectorMap, groupMap);
      if (remapped !== null) memberRefs.push(remapped);
    }
    if (memberRefs.length === 0) continue;
    groups.push({
      id: cloneId,
      memberRefs,
      ...(group.locked === true ? { locked: true } : {}),
      ...(group.templateInstance === true ? { templateInstance: true } : {}),
    });
  }

  const outerRefs: GroupMemberRef[] = [];
  for (const ref of snapshot.topLayerRefs) {
    const remapped = remapMemberRef(ref, nodeMap, connectorMap, groupMap);
    if (remapped !== null) outerRefs.push(remapped);
  }
  if (outerRefs.length === 0) {
    return null;
  }

  const instanceGroup: SelectionGroupRecord = {
    id: store.createGroupId(),
    memberRefs: outerRefs,
    templateInstance: true,
  };

  const nextSelection: SelectionState = {
    nodeIds: [],
    connectorIds: [],
    groupIds: [instanceGroup.id],
  };

  return new PlaceTemplateCommand(
    nodes,
    connectors,
    groups,
    instanceGroup,
    previousSelection,
    nextSelection,
  );
}
