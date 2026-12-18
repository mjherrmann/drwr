/**
 * Build a Template_Snapshot from the current selection without mutating the document.
 */

import type { SelectionClipboardNodeEntry } from "../clipboard/types";
import type { SelectionState } from "../engine/types";
import { freeEndpoint, isFreeEndpoint, portEndpoint } from "../geometry/endpoints";
import type { TemplateSnapshot } from "../persistence/templates/types";
import type { NodeRegistry } from "../plugins/types";
import { buildGroupIndex, documentGroups } from "../selection/groupIndex";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  EndpointRef,
  GroupId,
  GroupMemberRef,
  NodeId,
  NodeRecord,
  SelectionGroupRecord,
} from "../types";
import { asConnectorId, asGroupId, asNodeId } from "../types";

function deepCopyNode(node: NodeRecord): NodeRecord {
  return structuredClone(node);
}

function deepCopyConnector(connector: ConnectorRecord): ConnectorRecord {
  return structuredClone(connector);
}

function serializeAdapterPayload(nodeRegistry: NodeRegistry, node: NodeRecord): unknown {
  const def = nodeRegistry.get(node.type);
  if (def === undefined) {
    return {};
  }
  return structuredClone(def.renderers.json.serialize(node));
}

type Closure = {
  readonly nodeIds: ReadonlySet<NodeId>;
  readonly connectorIds: ReadonlySet<ConnectorId>;
  readonly groupIds: ReadonlySet<GroupId>;
};

/** Collect nodes, connectors, and nested groups reachable from the top-layer selection. */
function collectSelectionClosure(doc: DiagramDocument, selection: SelectionState): Closure {
  const index = buildGroupIndex(doc);
  const nodeIds = new Set<NodeId>();
  const connectorIds = new Set<ConnectorId>();
  const groupIds = new Set<GroupId>();

  const addNode = (id: NodeId): void => {
    nodeIds.add(id);
  };

  const addConnector = (id: ConnectorId): void => {
    // Do not pull in unselected endpoint shapes — dangling connectors are dropped later.
    connectorIds.add(id);
  };

  const collectFromGroup = (groupId: GroupId): void => {
    if (groupIds.has(groupId)) return;
    const group = index.byId.get(groupId);
    if (group === undefined) return;
    groupIds.add(groupId);
    for (const ref of group.memberRefs) {
      if (ref.kind === "node") addNode(ref.id);
      else if (ref.kind === "connector") addConnector(ref.id);
      else collectFromGroup(ref.id);
    }
  };

  for (const id of selection.nodeIds) addNode(id);
  for (const id of selection.connectorIds) addConnector(id);
  for (const id of selection.groupIds) collectFromGroup(id);

  return { nodeIds, connectorIds, groupIds };
}

/** True when every port endpoint resolves into `nodeIds` (free ends always ok). */
function connectorEndpointsAreCovered(
  connector: ConnectorRecord,
  nodeIds: ReadonlySet<NodeId>,
): boolean {
  const covered = (endpoint: EndpointRef): boolean => {
    if (isFreeEndpoint(endpoint)) return true;
    return nodeIds.has(endpoint.nodeId);
  };
  return covered(connector.source) && covered(connector.target);
}

/**
 * Place-time template shells are not part of the reusable definition — peel them
 * so each Save as Template captures members as a fresh snapshot (new icon / ids).
 */
function peelTemplateInstanceShells(
  doc: DiagramDocument,
  selection: SelectionState,
): SelectionState {
  const index = buildGroupIndex(doc);
  const nodeIds = [...selection.nodeIds];
  const connectorIds = [...selection.connectorIds];
  const groupIds: GroupId[] = [];

  for (const groupId of selection.groupIds) {
    const group = index.byId.get(groupId);
    if (group?.templateInstance === true) {
      for (const ref of group.memberRefs) {
        if (ref.kind === "node") nodeIds.push(ref.id);
        else if (ref.kind === "connector") connectorIds.push(ref.id);
        else groupIds.push(ref.id);
      }
    } else {
      groupIds.push(groupId);
    }
  }

  return { nodeIds, connectorIds, groupIds };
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

/**
 * Snapshot selected content for a template definition.
 * Returns `null` when nothing placeable (no nodes and no connectors).
 * Does not call `addGroup` or mutate the live document.
 */
export function buildTemplateSnapshot(
  nodeRegistry: NodeRegistry,
  doc: DiagramDocument,
  selection: SelectionState,
  options: { readonly allocateLocalId: () => string },
): TemplateSnapshot | null {
  const peeled = peelTemplateInstanceShells(doc, selection);
  const closure = collectSelectionClosure(doc, peeled);
  if (closure.nodeIds.size === 0 && closure.connectorIds.size === 0) {
    return null;
  }

  const connectorsById = new Map(
    doc.connectors.map((connector) => [connector.id, connector] as const),
  );

  // Keep only connectors whose port ends are already in the selected node set.
  const keptConnectorIds = new Set<ConnectorId>();
  for (const id of closure.connectorIds) {
    const connector = connectorsById.get(id);
    if (connector === undefined) continue;
    if (connectorEndpointsAreCovered(connector, closure.nodeIds)) {
      keptConnectorIds.add(id);
    }
  }

  if (closure.nodeIds.size === 0 && keptConnectorIds.size === 0) {
    return null;
  }

  const nodeMap = new Map<NodeId, NodeId>();
  const connectorMap = new Map<ConnectorId, ConnectorId>();
  const groupMap = new Map<GroupId, GroupId>();

  for (const id of closure.nodeIds) {
    nodeMap.set(id, asNodeId(options.allocateLocalId()));
  }
  for (const id of keptConnectorIds) {
    connectorMap.set(id, asConnectorId(options.allocateLocalId()));
  }
  for (const id of closure.groupIds) {
    groupMap.set(id, asGroupId(options.allocateLocalId()));
  }

  const nodesById = new Map(doc.nodes.map((node) => [node.id, node] as const));

  const nodes: SelectionClipboardNodeEntry[] = [];
  for (const sourceId of closure.nodeIds) {
    const source = nodesById.get(sourceId);
    const localId = nodeMap.get(sourceId);
    if (source === undefined || localId === undefined) continue;
    const clone = deepCopyNode(source);
    nodes.push({
      node: { ...clone, id: localId },
      adapterPayload: serializeAdapterPayload(nodeRegistry, source),
    });
  }

  const connectors: ConnectorRecord[] = [];
  for (const sourceId of keptConnectorIds) {
    const source = connectorsById.get(sourceId);
    const localId = connectorMap.get(sourceId);
    if (source === undefined || localId === undefined) continue;
    const remapEnd = (endpoint: EndpointRef): EndpointRef | null => {
      if (isFreeEndpoint(endpoint)) return freeEndpoint(endpoint.position);
      const mapped = nodeMap.get(endpoint.nodeId);
      if (mapped === undefined) return null;
      return portEndpoint(mapped, endpoint.portId);
    };
    const sourceEnd = remapEnd(source.source);
    const targetEnd = remapEnd(source.target);
    if (sourceEnd === null || targetEnd === null) continue;
    const clone = deepCopyConnector(source);
    connectors.push({
      ...clone,
      id: localId,
      source: sourceEnd,
      target: targetEnd,
    });
  }

  if (nodes.length === 0 && connectors.length === 0) {
    return null;
  }

  const groups: SelectionGroupRecord[] = [];
  for (const group of documentGroups(doc)) {
    if (!closure.groupIds.has(group.id)) continue;
    // Place-time shells are peeled above; never persist templateInstance in definitions.
    if (group.templateInstance === true) continue;
    const localId = groupMap.get(group.id);
    if (localId === undefined) continue;
    const memberRefs: GroupMemberRef[] = [];
    for (const ref of group.memberRefs) {
      const remapped = remapMemberRef(ref, nodeMap, connectorMap, groupMap);
      if (remapped !== null) memberRefs.push(remapped);
    }
    if (memberRefs.length === 0) continue;
    const clone: SelectionGroupRecord = {
      id: localId,
      memberRefs,
      ...(group.locked === true ? { locked: true } : {}),
    };
    groups.push(clone);
  }

  const topLayerRefs: GroupMemberRef[] = [];
  for (const id of peeled.nodeIds) {
    const remapped = nodeMap.get(id);
    if (remapped !== undefined) topLayerRefs.push({ kind: "node", id: remapped });
  }
  for (const id of peeled.connectorIds) {
    const remapped = connectorMap.get(id);
    if (remapped !== undefined) topLayerRefs.push({ kind: "connector", id: remapped });
  }
  for (const id of peeled.groupIds) {
    const remapped = groupMap.get(id);
    if (remapped !== undefined) topLayerRefs.push({ kind: "group", id: remapped });
  }

  if (topLayerRefs.length === 0) {
    return null;
  }

  return { nodes, connectors, groups, topLayerRefs };
}
